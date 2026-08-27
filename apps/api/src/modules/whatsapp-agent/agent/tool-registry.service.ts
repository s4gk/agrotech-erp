import { Inject, Injectable, Logger } from '@nestjs/common';
import { ResolvedIdentity } from '../dto/agent-intent';
import { BotResolvers } from './bot-resolvers';
import { PendingActionStore } from './pending-action.store';
import {
  PERMISSION_DENIED,
  PreparedRun,
  TOOL_GROUP,
  ToolContext,
  ToolDef,
  ToolGroup,
  roleAllowed,
} from './tool.types';
import { UserRole } from '@agrotech/shared';
import { CounterpartyKind } from '@prisma/client';

/** Forma de una herramienta en el formato que espera la API de OpenAI. */
interface OpenAiTool {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

/**
 * Registro central de herramientas. Colecciona todos los ToolGroup inyectados,
 * expone el catálogo en formato OpenAI y despacha la ejecución por nombre,
 * aplicando RBAC y construyendo el ToolContext (con prepare/resolvers) por
 * petición.
 *
 * Incluye además las herramientas transversales `confirmar_accion` y
 * `cancelar_accion`, que materializan el protocolo de confirmación de dos pasos.
 */
@Injectable()
export class ToolRegistry {
  private readonly logger = new Logger(ToolRegistry.name);
  private readonly byName = new Map<string, ToolDef>();

  constructor(
    @Inject(TOOL_GROUP) private readonly groups: ToolGroup[],
    private readonly pending: PendingActionStore,
    private readonly resolvers: BotResolvers,
  ) {
    for (const group of this.groups) {
      for (const tool of group.tools()) {
        if (this.byName.has(tool.name)) {
          this.logger.warn(`Herramienta duplicada ignorada: ${tool.name}`);
          continue;
        }
        this.byName.set(tool.name, tool);
      }
    }
    for (const t of this.confirmationTools()) this.byName.set(t.name, t);
    this.logger.log(`Registradas ${this.byName.size} herramientas para el chatbot.`);
  }

  /** Catálogo completo en formato OpenAI (se envía en cada llamada al LLM). */
  openaiTools(): OpenAiTool[] {
    return [...this.byName.values()].map((t) => ({
      type: 'function',
      function: { name: t.name, description: t.description, parameters: t.parameters },
    }));
  }

  /**
   * Ejecuta una herramienta por nombre. Nunca lanza: cualquier fallo se
   * convierte en texto para que el LLM lo comunique al usuario.
   */
  async execute(
    name: string,
    args: Record<string, unknown>,
    identity: ResolvedIdentity,
    convKey: string,
  ): Promise<string> {
    const tool = this.byName.get(name);
    if (!tool) return `Herramienta desconocida: ${name}.`;

    if (!roleAllowed(identity.role, tool.roles)) {
      return `${PERMISSION_DENIED}: el rol ${identity.role} no puede usar "${name}".`;
    }

    try {
      return await tool.handler(args ?? {}, this.buildContext(identity, convKey));
    } catch (e) {
      this.logger.error(`Error en herramienta ${name}: ${msg(e)}`);
      return `Ocurrió un error ejecutando "${name}": ${msg(e)}`;
    }
  }

  /** Construye el contexto que reciben los handlers en esta petición. */
  private buildContext(identity: ResolvedIdentity, convKey: string): ToolContext {
    return {
      identity,
      convKey,
      prepare: (summary: string, allowedRoles: UserRole[] | undefined, run: PreparedRun) => {
        this.pending.set(convKey, { summary, allowedRoles, run });
        return (
          `PREPARADO (sin ejecutar). Muéstrale al usuario este resumen y pídele ` +
          `que confirme con SÍ o cancele con NO:\n${summary}`
        );
      },
      /**
       * El motor legado no tiene transporte de adjuntos: se responde `false`
       * para que la herramienta caiga en su texto de respaldo. Devolver `true`
       * en falso dejaría a la persona esperando un PDF que nadie va a mandar.
       */
      sendDocument: async () => false,

      resolveAnimal: (tag: string) => this.resolvers.resolveAnimal(tag, identity),
      resolveFarmId: (hint?: string) => this.resolvers.resolveFarmId(identity, hint),
      resolveCounterparty: (name: string, kind?: CounterpartyKind) =>
        this.resolvers.resolveCounterparty(name, identity, kind),
      resolveSupply: (name: string) => this.resolvers.resolveSupply(name, identity),
    };
  }

  /** Herramientas transversales de confirmación/cancelación. */
  private confirmationTools(): ToolDef[] {
    return [
      {
        name: 'confirmar_accion',
        description:
          'Ejecuta la acción de alto impacto previamente PREPARADA, sólo cuando el ' +
          'usuario la confirmó explícitamente (sí, confirmo, dale).',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        handler: async (_args, ctx) => {
          const action = this.pending.take(ctx.convKey);
          if (!action) {
            return 'No hay ninguna acción pendiente de confirmar. Pregunta al usuario qué desea hacer.';
          }
          if (!roleAllowed(ctx.identity.role, action.allowedRoles)) {
            return `${PERMISSION_DENIED}: el rol ${ctx.identity.role} ya no puede ejecutar esta acción.`;
          }
          try {
            return await action.run(ctx.identity);
          } catch (e) {
            return `No se pudo ejecutar la acción: ${msg(e)}`;
          }
        },
      },
      {
        name: 'cancelar_accion',
        description:
          'Descarta la acción de alto impacto pendiente cuando el usuario la rechaza ' +
          '(no, cancela, mejor no).',
        parameters: { type: 'object', properties: {}, additionalProperties: false },
        handler: async (_args, ctx) => {
          const had = this.pending.has(ctx.convKey);
          this.pending.clear(ctx.convKey);
          return had ? 'Acción cancelada. No se registró nada.' : 'No había nada pendiente.';
        },
      },
    ];
  }
}

function msg(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
