import { CounterpartyKind } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { ResolvedIdentity } from '../dto/agent-intent';

/**
 * Tipos base del agente conversacional de WhatsApp.
 *
 * Una "herramienta" (ToolDef) es una función que el LLM puede invocar vía
 * function-calling. Cada grupo de herramientas (ToolGroup) envuelve uno o
 * varios servicios del ERP y expone acciones de lectura/escritura ya acotadas
 * al tenant del remitente y autorizadas por su rol.
 */

/** Esquema JSON de los parámetros de una herramienta (formato OpenAI/JSON-Schema). */
export type JsonSchema = Record<string, unknown>;

/**
 * Cierre que ejecuta una escritura ya PREPARADA, cuando el usuario confirma.
 * Recibe la identidad vigente (re-validada) para auditar quién ejecutó.
 */
export type PreparedRun = (identity: ResolvedIdentity) => Promise<string>;

/** Contexto que recibe cada handler de herramienta en tiempo de ejecución. */
export interface ToolContext {
  /** Identidad (tenant + rol) del remitente; toda operación se acota aquí. */
  readonly identity: ResolvedIdentity;
  /** Clave de conversación (transporte+teléfono); aísla historial y pendientes. */
  readonly convKey: string;

  /**
   * Prepara una escritura de alto impacto SIN ejecutarla: guarda el cierre
   * `run` como acción pendiente y devuelve el texto PREPARADO que el LLM debe
   * mostrar al usuario para que confirme (SÍ) o cancele (NO). La ejecución real
   * ocurre cuando el LLM llame a `confirmar_accion`.
   */
  prepare(summary: string, allowedRoles: UserRole[] | undefined, run: PreparedRun): string;

  /**
   * Resuelve una chapeta (oficial o particular) a un animal del tenant. Si no
   * existe o es ambigua, devuelve `{ error }` con un mensaje listo para el LLM.
   */
  resolveAnimal(
    tag: string,
  ): Promise<
    | { id: string; farmId: string; label: string }
    | { error: string }
  >;

  /**
   * Devuelve un farmId para operaciones que lo requieren. Usa la finca del
   * worker si la tiene; si no, y la organización tiene una sola finca, la usa;
   * si hay varias, devuelve `{ error }` pidiendo que el usuario especifique.
   */
  resolveFarmId(
    hint?: string,
  ): Promise<{ farmId: string } | { error: string }>;

  /**
   * Resuelve un cliente/proveedor por razón social, nombre comercial o NIT.
   * `kind` acota la búsqueda al lado que corresponda (CLIENT para cartera por
   * cobrar, SUPPLIER para compras); BOTH siempre entra.
   */
  resolveCounterparty(
    name: string,
    kind?: CounterpartyKind,
  ): Promise<{ id: string; label: string } | { error: string }>;

  /**
   * Envía un archivo (PDF) a la conversación. Devuelve false si el transporte
   * no puede entregarlo — p. ej. sin URL pública configurada — para que la
   * herramienta responda con el texto en vez de dejar a la persona esperando
   * un adjunto que nunca llega.
   */
  sendDocument(doc: {
    data: Buffer;
    fileName: string;
    mimetype: string;
    caption?: string;
  }): Promise<boolean>;

  /** Resuelve un insumo por nombre (para kardex y movimientos de inventario). */
  resolveSupply(
    name: string,
  ): Promise<{ id: string; label: string; unit: string } | { error: string }>;
}

/** Definición de una herramienta invocable por el LLM. */
export interface ToolDef {
  /** Nombre único (snake_case en español) expuesto al LLM. */
  name: string;
  /** Descripción breve de qué hace y cuándo usarla (la lee el LLM). */
  description: string;
  /** JSON Schema de los argumentos. */
  parameters: JsonSchema;
  /**
   * Roles autorizados. Si se omite, cualquier rol autenticado puede usarla.
   * READ_ONLY normalmente sólo debe figurar en herramientas de lectura.
   */
  roles?: UserRole[];
  /** Lógica de la herramienta. Devuelve SIEMPRE texto (resultado o error legible). */
  handler(args: Record<string, unknown>, ctx: ToolContext): Promise<string>;
}

/** Un proveedor que aporta un conjunto de herramientas al registro. */
export interface ToolGroup {
  tools(): ToolDef[];
}

/** Token DI para coleccionar todos los ToolGroup vía multi-inject. */
export const TOOL_GROUP = Symbol('WHATSAPP_TOOL_GROUP');

/** Mensaje estándar de denegación por RBAC (lo interpreta el system prompt). */
export const PERMISSION_DENIED = 'PERMISO_DENEGADO';

/** ¿El rol está dentro de la lista de permitidos? (lista vacía/undefined = todos). */
export function roleAllowed(role: UserRole, allowed?: UserRole[]): boolean {
  if (!allowed || allowed.length === 0) return true;
  return allowed.includes(role);
}
