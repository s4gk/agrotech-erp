import { BadRequestException, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../../prisma/prisma.service';
import { MessagingService } from '../../messaging/messaging.service';
import { ToolRegistry } from '../agent/tool-registry.service';
import { SendTestDto } from './chatbot-admin.dto';

/** Estado del bot derivado del entorno (sin exponer NUNCA los secretos). */
export interface ChatbotStatus {
  aiEnabled: boolean;
  twilioConfigured: boolean;
  signatureValidation: boolean;
  whatsappFrom: string | null;
  model: string;
  sttModel: string;
  toolCount: number;
  webhookUrl: string | null;
}

/**
 * Lógica del panel de administración del chatbot:
 *  - `status()`: lee el entorno para reportar si el bot está operativo y la URL
 *    del webhook a registrar en Twilio. No devuelve claves, sólo banderas.
 *  - `sendTest()`: envía un mensaje de prueba por el canal de WhatsApp.
 *
 * La gestión de qué teléfono identifica a cada persona vive en el módulo
 * `people` (directorio de personas), no aquí.
 */
@Injectable()
export class ChatbotAdminService {
  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly registry: ToolRegistry,
    private readonly messaging: MessagingService,
  ) {}

  status(): ChatbotStatus {
    const base = this.config.get<string>('WHATSAPP_WEBHOOK_BASE_URL')?.replace(/\/+$/, '') ?? null;
    const sid = this.config.get<string>('TWILIO_ACCOUNT_SID');
    const token = this.config.get<string>('TWILIO_AUTH_TOKEN');
    return {
      aiEnabled: Boolean(this.config.get<string>('OPENAI_API_KEY')),
      twilioConfigured: Boolean(sid && token),
      signatureValidation: Boolean(token),
      whatsappFrom: this.config.get<string>('TWILIO_WHATSAPP_FROM') ?? null,
      model:
        this.config.get<string>('WHATSAPP_BOT_MODEL') ??
        this.config.get<string>('OPENAI_LLM_MODEL') ??
        'gpt-4o-mini',
      sttModel: this.config.get<string>('OPENAI_STT_MODEL') ?? 'whisper-1',
      toolCount: this.registry.openaiTools().length,
      webhookUrl: base ? `${base}/api/v1/whatsapp-agent/inbound` : null,
    };
  }

  /**
   * Envía un mensaje de prueba por WhatsApp. Devuelve el `status` del outbox:
   *  - SENT  → enviado por Twilio
   *  - STUB  → sin credenciales Twilio: se registró pero NO se envió
   *  - FAILED → Twilio devolvió error (incluido en `error`)
   */
  async sendTest(
    organizationId: string,
    dto: SendTestDto,
  ): Promise<{ status: string; to: string; error: string | null }> {
    const to = this.normalizePhone(dto.to);
    if (!to) throw new BadRequestException('Número de teléfono inválido.');
    const body =
      dto.body?.trim() ||
      '✅ Mensaje de prueba del asistente de WhatsApp de AgriTech. Si recibes esto, la integración funciona.';

    const log = (await this.messaging.send(organizationId, {
      channel: 'WHATSAPP',
      to,
      body,
    })) as { status: string; toPhone: string; error?: string | null };

    return { status: log.status, to: log.toPhone, error: log.error ?? null };
  }

  /** Normaliza a `+<dígitos>` o `null` (vacío = desvincular). */
  private normalizePhone(raw?: string | null): string | null {
    const digits = (raw ?? '').replace(/\D/g, '');
    return digits.length ? `+${digits}` : null;
  }
}
