import { Inject, Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AgentEngine, identityFrom, type AgentUser } from '@s4gk/wa-agent';
import { OpenAiProvider } from '@s4gk/wa-agent/openai';
import { TwilioTransport } from '@s4gk/wa-agent/twilio';
import { KapsoTransport } from '@s4gk/wa-agent/kapso';
import { WhisperTranscriber } from '@s4gk/wa-agent/whisper';
import { AuditChannel } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { AuditService } from '../../../common/audit/audit.service';
import { IdentityResolverService } from '../identity-resolver.service';
import { ResolvedIdentity } from '../dto/agent-intent';
import { BotResolvers } from '../agent/bot-resolvers';
import { TOOL_GROUP, ToolGroup } from '../agent/tool.types';
import { buildSystemPrompt } from '../agent/system-prompt';
import { LegacyToolsetAdapter } from './legacy-toolset.adapter';
import { RedisSessionStore } from './redis-session.store';
import { RedisBudgetProvider } from './redis-budget.provider';
import { WaMediaService } from './wa-media.service';
import { permissionsForRole } from './permissions';
import { domainOfGroup } from './tool-domains';

/**
 * Motor del agente de WhatsApp, montado sobre `@s4gk/wa-agent`.
 *
 * Sustituye al bucle de function-calling escrito a mano. Lo que gana el ERP con
 * el cambio, y que antes no tenía ninguno:
 *
 *  - **tope de gasto** (la factura sorpresa era cuestión de tiempo),
 *  - **deduplicación** de webhooks — Twilio reintenta, y el bot registraba dos
 *    veces el mismo pesaje,
 *  - **rate-limit** por usuario,
 *  - **confirmación determinista**: el SÍ/NO lo interpreta un parser, no el
 *    modelo, que llegaba a describir en pasado acciones aún no ejecutadas,
 *  - **envío de documentos**: reportes en PDF por el chat,
 *  - **auditoría** de cada escritura.
 *
 * La identidad y el RBAC siguen siendo los del ERP: el motor recibe los permisos
 * ya traducidos desde el rol (ver `permissions.ts`).
 */
@Injectable()
export class AgroAgentService implements OnModuleInit {
  private readonly logger = new Logger(AgroAgentService.name);
  private engine?: AgentEngine;
  private transport?: TwilioTransport | KapsoTransport;
  /** Identidades resueltas por conversación, para que los toolsets las lean. */
  private readonly identities = new Map<string, ResolvedIdentity>();

  constructor(
    private readonly config: ConfigService,
    private readonly identityResolver: IdentityResolverService,
    private readonly resolvers: BotResolvers,
    private readonly store: RedisSessionStore,
    private readonly budget: RedisBudgetProvider,
    private readonly media: WaMediaService,
    private readonly audit: AuditService,
    @Optional() @Inject(TOOL_GROUP) private readonly groups: ToolGroup[] = [],
  ) {}

  get enabled(): boolean {
    return Boolean(this.engine);
  }

  async onModuleInit() {
    const apiKey = this.config.get<string>('OPENAI_API_KEY');
    if (!apiKey) {
      this.logger.warn('OPENAI_API_KEY ausente: el agente de WhatsApp queda desactivado.');
      return;
    }

    // Con KAPSO_API_KEY el bot habla por Kapso (WhatsApp oficial); si no, por
    // Twilio como hasta ahora. Uno u otro: el webhook de cada uno es distinto.
    this.transport = this.config.get<string>('KAPSO_API_KEY')
      ? new KapsoTransport({
          apiKey: this.config.get('KAPSO_API_KEY'),
          phoneNumberId: this.config.get('KAPSO_PHONE_NUMBER_ID'),
          webhookSecret: this.config.get('KAPSO_WEBHOOK_SECRET'),
          logger: {
            log: (m: string) => this.logger.log(m),
            warn: (m: string) => this.logger.warn(m),
            error: (m: string) => this.logger.error(m),
          },
        })
      : new TwilioTransport({
          accountSid: this.config.get('TWILIO_ACCOUNT_SID'),
          authToken: this.config.get('TWILIO_AUTH_TOKEN'),
          from: this.config.get('TWILIO_WHATSAPP_FROM'),
          // Sin URL pública no se pueden mandar PDFs, pero el resto del bot funciona:
          // se omite el subidor en vez de tumbar el arranque.
          uploadMedia: this.media.ready
            ? (buffer, fileName, mimetype) => this.media.publish(buffer, fileName, mimetype)
            : undefined,
        });

    const adapter = new LegacyToolsetAdapter(
      this.groups.map((g) => ({ domain: domainOfGroup(g), tools: g.tools() })),
      this.resolvers,
      (ctx) => this.tryIdentityFor(ctx.convKey),
    );

    this.engine = new AgentEngine({
      provider: new OpenAiProvider({
        apiKey,
        model:
          this.config.get('WHATSAPP_BOT_MODEL') ??
          this.config.get('OPENAI_LLM_MODEL') ??
          'gpt-4o-mini',
      }),
      transports: [this.transport],
      store: this.store,
      budget: this.budget,
      transcriber: new WhisperTranscriber({
        apiKey,
        model: this.config.get('OPENAI_STT_MODEL') ?? 'whisper-1',
      }),
      identity: identityFrom(async (phone) => this.resolveUser(phone)),
      toolsets: [adapter],
      systemPrompt: (user) => buildSystemPrompt(this.identityFromUser(user)),
      // El texto de confirmación sale del resumen que armó la herramienta, sin
      // pasar por el modelo: lo que la persona confirma es EXACTAMENTE lo que
      // se va a ejecutar, y se ahorra una ida y vuelta completa al LLM.
      confirmPrompt: (pending) => pending.summary,
      maxToolIterations: 8,
      audit: async (entry) => {
        const detail = (entry.detail ?? {}) as Record<string, string | undefined>;
        // Sin tenant no se escribe: un rastro sin organización no se puede
        // consultar después y ensuciaría la tabla.
        if (!detail.organizationId) {
          this.logger.warn(`Auditoría sin organización para "${entry.action}"; se descarta.`);
          return;
        }
        await this.audit.record({
          organizationId: detail.organizationId,
          actorId: entry.userId,
          actorType: detail.actorType ?? null,
          actorName: detail.actorName ?? null,
          channel: AuditChannel.WHATSAPP,
          action: entry.action,
          summary: entry.summary,
        });
      },
      logger: {
        log: (m: string) => this.logger.log(m),
        warn: (m: string) => this.logger.warn(m),
        error: (m: string) => this.logger.error(m),
      },
    });

    try {
      await this.engine.start();
    } catch (err) {
      // El agente es una función del ERP, no su cimiento: si no levanta, el
      // resto del sistema tiene que seguir en pie. Antes, una excepción aquí
      // dejaba a Nest sin arrancar y la API entraba en bucle de reinicio.
      this.engine = undefined;
      this.logger.error(
        `El agente de WhatsApp no pudo iniciar y queda desactivado: ${(err as Error).message}`,
      );
      return;
    }

    const toolCount = this.groups.reduce((a, g) => a + g.tools().length, 0);
    this.logger.log(
      `Agente de WhatsApp activo: ${toolCount} herramientas en ${this.groups.length} dominios.`,
    );
  }

  /**
   * Resuelve el número entrante a un usuario del motor.
   *
   * La `ResolvedIdentity` completa (organización, finca, rol) se guarda aparte
   * y se recupera por `convKey` en los toolsets: el motor solo necesita id,
   * nombre y permisos, y meter el objeto entero en `meta` obligaría a
   * serializarlo en cada turno.
   */
  private async resolveUser(phone: string): Promise<AgentUser | null> {
    try {
      const identity = await this.identityResolver.resolve(phone);
      // Misma clave que arma el motor: `${transporte}:${teléfono sin +}`.
      const convKey = `${this.transport?.name ?? 'twilio'}:${identity.phone.replace(/^\+/, '')}`;
      this.identities.set(convKey, identity);
      return {
        id: identity.actorId,
        name: identity.displayName,
        permissions: permissionsForRole(identity.role),
        meta: {
          organizationId: identity.organizationId,
          role: identity.role,
          farmId: identity.farmId,
        },
      };
    } catch {
      // Número desconocido: el motor lo ignora en silencio, que es lo correcto.
      // Contestar "no te conozco" a cualquiera convierte el número en un
      // confirmador gratuito de que la línea existe.
      return null;
    }
  }

  /**
   * Identidad de la conversación, o `null` si todavía no hay ninguna.
   *
   * El motor pide el catálogo de herramientas al ARRANCAR, con un contexto sin
   * conversación. Lanzar ahí tumbaba el arranque de toda la API — el bot es una
   * función del ERP, no al revés. Devolver null deja que el adaptador liste el
   * catálogo sin filtrar por rol, que es lo correcto para un sondeo sin usuario.
   */
  private tryIdentityFor(convKey: string): ResolvedIdentity | null {
    return this.identities.get(convKey) ?? null;
  }

  private identityFromUser(user: AgentUser): ResolvedIdentity {
    const meta = (user.meta ?? {}) as Record<string, unknown>;
    return {
      organizationId: String(meta.organizationId ?? ''),
      actorId: user.id,
      actorType: 'USER',
      displayName: user.name,
      phone: '',
      farmId: (meta.farmId as string | null) ?? null,
      role: (meta.role as UserRole) ?? UserRole.WORKER,
    };
  }

  /** Entrada del webhook de Twilio (ya verificada la firma por el guard). */
  async handleTwilioWebhook(params: Record<string, unknown>): Promise<void> {
    if (!(this.transport instanceof TwilioTransport)) return;
    await this.transport.processWebhook(params);
  }

  /** ¿El bot está atendiendo por Kapso? */
  get usesKapso(): boolean {
    return this.transport instanceof KapsoTransport;
  }

  /**
   * Entrada del webhook de Kapso. Verifica la firma HMAC sobre el cuerpo crudo
   * (fail-closed en producción si falta KAPSO_WEBHOOK_SECRET). Devuelve false
   * si la firma no es válida, para que el controller responda 403.
   */
  handleKapsoWebhook(rawBody: Buffer | undefined, signature: string | undefined): boolean {
    if (!(this.transport instanceof KapsoTransport) || !rawBody) return false;
    if (!this.transport.verifySignature(rawBody, signature)) return false;
    let body: unknown;
    try {
      body = JSON.parse(rawBody.toString('utf8'));
    } catch {
      this.logger.warn('Webhook de Kapso con firma válida pero cuerpo no JSON; se ignora.');
      return true;
    }
    // processWebhook despacha cada mensaje en segundo plano y nunca lanza.
    this.transport.processWebhook(body);
    return true;
  }

  /** Estado para la vista de administración. */
  async status() {
    const spent = await this.budget.spentToday();
    return {
      enabled: this.enabled,
      toolCount: this.groups.reduce((a, g) => a + g.tools().length, 0),
      domains: this.groups.length,
      mediaReady: this.media.ready,
      spentTodayUsd: +spent.totalUsd.toFixed(4),
      dailyCapUsd: spent.capUsd,
    };
  }
}
