import { Logger } from '@nestjs/common';
import type { Toolset, ToolContext as EngineCtx } from '@s4gk/wa-agent';
import { PERMISSION_DENIED as ENGINE_DENIED } from '@s4gk/wa-agent';
import type { ToolDef as EngineToolDef } from '@s4gk/wa-agent';
import { UserRole } from '@agrotech/shared';
import {
  ToolContext as LegacyCtx,
  ToolDef as LegacyToolDef,
  PERMISSION_DENIED as LEGACY_DENIED,
  roleAllowed,
} from '../agent/tool.types';
import { ResolvedIdentity } from '../dto/agent-intent';
import { BotResolvers } from '../agent/bot-resolvers';
import { permissionForTool, isWriteTool } from './permissions';

/** Clave interna donde el adaptador guarda los argumentos originales al preparar. */
const ORIGINAL_ARGS = '__args';

/**
 * Adapta las herramientas ya escritas del ERP al contrato `Toolset` del motor.
 *
 * ── Por qué un adaptador y no una reescritura ────────────────────────────────
 * Las 47 herramientas existentes ya resuelven chapetas, validan el tenant y
 * arman resúmenes en español. Reescribirlas para el nuevo contrato habría sido
 * tocar miles de líneas probadas para no cambiar ni una regla de negocio.
 *
 * ── El truco del `commitInput` ───────────────────────────────────────────────
 * El motor exige que la acción pendiente sea SERIALIZABLE (así sobrevive a un
 * reinicio y a varias instancias), pero las herramientas viejas preparan
 * escrituras con un CLOSURE: `ctx.prepare(resumen, roles, run)`.
 *
 * En lugar de serializar el closure —que no se puede— se serializan los
 * ARGUMENTOS ORIGINALES. Al confirmar, el motor re-ejecuta esta misma
 * herramienta con `committing = true`; el adaptador vuelve a llamar al handler
 * con esos argumentos y, esta vez, `ctx.prepare` no prepara nada: ejecuta el
 * `run` de inmediato y devuelve su resultado.
 *
 * El efecto es que la herramienta se escribe una sola vez, en el estilo viejo, y
 * funciona con la confirmación determinista del motor.
 *
 * Consecuencia deliberada: el `run` se construye DOS veces (al preparar y al
 * confirmar), así que la fase de preparación debe ser libre de efectos. Todas
 * las herramientas actuales lo son —resuelven y validan, no escriben—, y una que
 * no lo fuera estaría mal escrita también en el diseño anterior.
 */
export class LegacyToolsetAdapter implements Toolset {
  private readonly logger = new Logger(LegacyToolsetAdapter.name);
  private readonly byName = new Map<string, { def: LegacyToolDef; domain: string }>();

  constructor(
    groups: Array<{ domain: string; tools: LegacyToolDef[] }>,
    private readonly resolvers: BotResolvers,
    /**
     * Identidad de la conversación. Devuelve `null` cuando el motor sondea el
     * catálogo al arrancar, antes de que exista conversación alguna.
     */
    private readonly identityOf: (ctx: EngineCtx) => ResolvedIdentity | null,
  ) {
    for (const g of groups) {
      for (const def of g.tools) {
        if (this.byName.has(def.name)) {
          // Dos herramientas con el mismo nombre: el modelo no podría distinguirlas
          // y el registro se resolvería por orden de carga. Es un error de código.
          throw new Error(`Herramienta duplicada en el registro del agente: ${def.name}`);
        }
        this.byName.set(def.name, { def, domain: g.domain });
      }
    }
  }

  /** Solo se le ofrecen al modelo las herramientas que el usuario puede usar. */
  definitions(ctx: EngineCtx): EngineToolDef[] {
    // Sin identidad (sondeo del catálogo al arrancar) no se filtra por rol; el
    // filtro por permiso del motor sigue aplicándose. Nunca se ejecuta nada por
    // esta vía: `execute` sí exige identidad.
    const role = this.identityOf(ctx)?.role;
    const out: EngineToolDef[] = [];
    for (const { def, domain } of this.byName.values()) {
      if (role !== undefined && !roleAllowed(role, def.roles)) continue;
      if (!ctx.can(permissionForTool(def.name, domain))) continue;
      out.push({
        name: def.name,
        description: def.description,
        input_schema: def.parameters as EngineToolDef['input_schema'],
      });
    }
    return out;
  }

  async execute(
    name: string,
    input: Record<string, unknown>,
    ctx: EngineCtx,
  ): Promise<string> {
    const entry = this.byName.get(name);
    if (!entry) return `Herramienta desconocida: ${name}`;

    const { def, domain } = entry;
    const identity = this.identityOf(ctx);
    if (!identity) {
      // Ejecutar sin tenant resuelto tocaría datos de una organización
      // indeterminada. Se corta aquí, no se adivina.
      this.logger.error(`Ejecución sin identidad resuelta: ${name} (${ctx.convKey})`);
      return 'No pude identificarte para esa operación. Vuelve a escribirme.';
    }
    const permission = permissionForTool(name, domain);

    // Doble verificación: el rol de la herramienta Y el permiso del motor. El
    // permiso se re-valida aquí también al confirmar, no solo al preparar.
    if (!roleAllowed(identity.role, def.roles) || !ctx.can(permission)) {
      return ENGINE_DENIED;
    }

    // Al confirmar, el input es el commitInput: se recuperan los argumentos
    // originales que se guardaron al preparar.
    const args = ctx.committing
      ? ((input[ORIGINAL_ARGS] as Record<string, unknown>) ?? {})
      : input;

    const legacyCtx = this.buildLegacyContext(ctx, identity, name, args, permission);

    try {
      const result = await def.handler(args, legacyCtx);
      // Las herramientas viejas devuelven su propia cadena de denegación.
      return result === LEGACY_DENIED ? ENGINE_DENIED : result;
    } catch (err) {
      this.logger.error(`Fallo en la herramienta ${name}: ${(err as Error).message}`);
      return 'No pude completar esa operación por un error del sistema. Inténtalo de nuevo o avisa al administrador.';
    }
  }

  private buildLegacyContext(
    ctx: EngineCtx,
    identity: ResolvedIdentity,
    toolName: string,
    args: Record<string, unknown>,
    permission: string,
  ): LegacyCtx {
    // Los resolvers reciben la identidad como parámetro; el contrato viejo del
    // ToolContext la da por implícita, así que se cierra sobre ella aquí.
    const r = this.resolvers;

    return {
      identity,
      convKey: ctx.convKey,

      prepare: (summary: string, allowedRoles: UserRole[] | undefined, run) => {
        if (ctx.committing) {
          // Fase 2: ya confirmó. Se ejecuta de verdad.
          // El resultado del `run` es una promesa; el handler la devuelve tal cual,
          // así que el `await` del `execute` de arriba la resuelve.
          if (!roleAllowed(identity.role, allowedRoles)) {
            return ENGINE_DENIED as unknown as string;
          }
          return this.commit(ctx, identity, toolName, summary, run) as unknown as string;
        }

        // Fase 1: se registra la acción pendiente con los argumentos originales.
        if (!roleAllowed(identity.role, allowedRoles)) {
          return ENGINE_DENIED;
        }
        return ctx.preparePending({
          summary,
          permission,
          commitInput: { [ORIGINAL_ARGS]: args },
        });
      },

      sendDocument: (doc) =>
        ctx.sendDocument({
          data: doc.data,
          fileName: doc.fileName,
          mimetype: doc.mimetype,
          caption: doc.caption,
        }),

      resolveAnimal: (tag) => r.resolveAnimal(tag, identity),
      resolveFarmId: (hint) => r.resolveFarmId(identity, hint),
      resolveCounterparty: (name, kind) => r.resolveCounterparty(name, identity, kind),
      resolveSupply: (name) => r.resolveSupply(name, identity),
    };
  }

  /** Ejecuta la escritura confirmada y deja el rastro de auditoría. */
  private async commit(
    ctx: EngineCtx,
    identity: ResolvedIdentity,
    toolName: string,
    summary: string,
    run: (identity: ResolvedIdentity) => Promise<string>,
  ): Promise<string> {
    const result = await run(identity);
    await ctx.audit({
      userId: identity.actorId,
      action: `whatsapp.${toolName}`,
      summary,
      // `AuditEntry` no lleva tenant: se adjunta aquí, que es el único punto
      // donde se conoce con certeza de quién es la escritura.
      detail: {
        organizationId: identity.organizationId,
        actorType: identity.actorType,
        actorName: identity.displayName,
        convKey: ctx.convKey,
      },
    });
    return result;
  }
}
