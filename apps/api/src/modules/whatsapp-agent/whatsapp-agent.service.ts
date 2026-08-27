import { Injectable, Logger } from '@nestjs/common';
import { MessagingService } from '../messaging/messaging.service';
import { AudioProcessorService, TranscriptionError } from './audio-processor.service';
import { IdentityResolverService, UnknownSenderError } from './identity-resolver.service';
import { ResolvedIdentity } from './dto/agent-intent';
import { TwilioWebhookDto } from './dto/twilio-webhook.dto';
import { ConfigService } from '@nestjs/config';
import { ChatbotService } from './agent/chatbot.service';
import { AgroAgentService } from './engine/agro-agent.service';
import { ConversationStore } from './agent/conversation.store';

/**
 * Orquestador del webhook entrante de WhatsApp. Flujo:
 *
 *   idempotencia → identidad (zero-click) → texto (directo o STT) → agente → respuesta
 *
 * El "agente" (ChatbotService) es un bucle de tool-calling que puede consultar y
 * operar todo el ERP. Este servicio sólo se encarga del transporte: deduplicar
 * reintentos de Twilio, resolver quién escribe, obtener el texto (transcribiendo
 * la nota de voz si hace falta) y devolver la respuesta por el mismo canal.
 *
 * Corre EN SEGUNDO PLANO (el controller ya respondió 200 a Twilio), así que
 * cualquier error se traduce a un mensaje amable de WhatsApp, no a un status HTTP.
 */
@Injectable()
export class WhatsappAgentService {
  private readonly logger = new Logger(WhatsappAgentService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly identityResolver: IdentityResolverService,
    private readonly audioProcessor: AudioProcessorService,
    private readonly chatbot: ChatbotService,
    private readonly conversations: ConversationStore,
    private readonly messaging: MessagingService,
    private readonly engine: AgroAgentService,
  ) {}

  /**
   * ¿Se atiende con el motor nuevo (@s4gk/wa-agent) o con el bucle legado?
   *
   * El conmutador existe para poder volver atrás SIN desplegar: si el motor
   * nuevo se comporta raro en producción, se cambia la variable y se recarga.
   * Por defecto activo; `WHATSAPP_ENGINE=legacy` vuelve al anterior.
   */
  private get useEngine(): boolean {
    if (!this.engine.enabled) return false;
    return (this.config.get<string>('WHATSAPP_ENGINE') ?? 'v2') !== 'legacy';
  }

  /** Punto de entrada del controller (fire-and-forget). NUNCA lanza. */
  async handleInbound(payload: TwilioWebhookDto): Promise<void> {
    // El motor nuevo trae SU PROPIA deduplicación, transcripción de voz,
    // rate-limit y confirmación: recibe el webhook crudo y hace todo el ciclo.
    // Por eso se deriva antes de la idempotencia de aquí, que duplicaría el
    // trabajo y además consumiría el MessageSid que el motor necesita ver.
    if (this.useEngine) {
      try {
        await this.engine.handleTwilioWebhook(
          payload as unknown as Record<string, unknown>,
        );
      } catch (err) {
        this.logger.error(
          `El motor del agente falló con ${payload.MessageSid}: ${(err as Error).message}`,
        );
      }
      return;
    }

    // 1) Idempotencia: Twilio reintenta; procesamos cada MessageSid una sola vez.
    const first = await this.conversations.markFirstSeen(payload.MessageSid);
    if (!first) {
      this.logger.debug(`Reintento ignorado: ${payload.MessageSid}`);
      return;
    }

    let identity: ResolvedIdentity | null = null;
    try {
      // 2) Zero-click auth: ¿quién es y a qué organización pertenece?
      identity = await this.identityResolver.resolve(payload.From);

      // 3) Texto del usuario: nota de voz transcrita o el cuerpo del mensaje.
      const text = await this.extractText(payload);
      if (!text) {
        await this.reply(
          identity,
          '👋 Escríbeme o envíame una *nota de voz* con lo que necesites: registrar un pesaje, ' +
            'consultar un animal, ver alertas, registrar una venta, etc.',
        );
        return;
      }

      // 4) Conversación: una por (organización, teléfono).
      const convKey = `wa:${identity.organizationId}:${identity.phone}`;
      const reply = await this.chatbot.handle(identity, text, convKey);
      await this.reply(identity, reply);
    } catch (err) {
      await this.handleError(err, identity, payload);
    }
  }

  /** Devuelve el texto del mensaje: transcribe el audio si lo hay, si no usa Body. */
  private async extractText(p: TwilioWebhookDto): Promise<string | null> {
    if (this.hasAudio(p)) {
      const transcript = await this.audioProcessor.transcribe(p.MediaUrl0!, p.MediaContentType0);
      return transcript.trim() || null;
    }
    const body = (p.Body ?? '').trim();
    return body || null;
  }

  private hasAudio(p: TwilioWebhookDto): boolean {
    const n = Number(p.NumMedia ?? '0');
    return n > 0 && !!p.MediaUrl0 && (p.MediaContentType0 ?? '').startsWith('audio/');
  }

  private async handleError(
    err: unknown,
    identity: ResolvedIdentity | null,
    payload: TwilioWebhookDto,
  ): Promise<void> {
    // Remitente desconocido: NO respondemos (evita spam/enumeración). Solo log.
    if (err instanceof UnknownSenderError) {
      this.logger.warn(err.message);
      return;
    }

    this.logger.error(
      `Fallo procesando ${payload.MessageSid} de ${payload.From}: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );

    if (!identity) return;

    if (err instanceof TranscriptionError) {
      await this.reply(identity, '🔇 No pude entender el audio. ¿Puedes grabar la nota de voz de nuevo, hablando claro?');
      return;
    }
    await this.reply(identity, '⚠️ Ocurrió un error procesando tu mensaje. Intenta de nuevo en un momento.');
  }

  private async reply(identity: ResolvedIdentity, body: string): Promise<void> {
    try {
      await this.messaging.send(identity.organizationId, {
        channel: 'WHATSAPP',
        to: identity.phone,
        body: body.slice(0, 1000), // límite del canal/DTO
      });
    } catch (e) {
      this.logger.error(`No se pudo responder a ${identity.phone}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
