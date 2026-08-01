import { UserRole } from '@agrotech/shared';

/**
 * Contrato de salida del agente LLM (intent-parser.service).
 *
 * El LLM NO toca la base de datos: su único trabajo es traducir lenguaje
 * natural en español a una de estas intenciones tipadas. La ejecución real
 * (y toda la autorización por tenant) vive en el CommandDispatcher.
 *
 * Modelamos las intenciones como una unión discriminada por `action`. La
 * acción CLARIFICATION es la vía de escape estructurada: cuando al trabajador
 * le falta un dato obligatorio (p.ej. no dijo el peso), el LLM debe devolver
 * CLARIFICATION con una pregunta amigable en vez de inventarse valores.
 */

export enum AgentAction {
  REGISTER_WEIGHT = 'REGISTER_WEIGHT',
  REGISTER_BIRTH = 'REGISTER_BIRTH',
  REGISTER_SALE = 'REGISTER_SALE',
  CLARIFICATION = 'CLARIFICATION',
  UNKNOWN = 'UNKNOWN',
}

/** Pesaje: mapea a CreateWeightDto tras resolver el tag → animalId. */
export interface RegisterWeightIntent {
  action: AgentAction.REGISTER_WEIGHT;
  /** Chapeta (oficial SINIGÁN o particular) tal como la dijo el trabajador. */
  animalTag: string;
  weightKg: number;
  /** ISO yyyy-mm-dd. Null = hoy (lo resuelve el dispatcher). */
  weightDate: string | null;
  /** Condición corporal 1-5, opcional. */
  bodyConditionScore: number | null;
  notes: string | null;
}

/** Nacimiento: registra evento BIRTH en la madre y (opcional) crea el ternero. */
export interface RegisterBirthIntent {
  action: AgentAction.REGISTER_BIRTH;
  /** Chapeta de la madre. */
  damTag: string;
  birthDate: string | null;
  /** Sexo de la cría: 'MALE' | 'FEMALE' | null si no se dijo. */
  calfSex: 'MALE' | 'FEMALE' | null;
  /** Chapeta de la cría, si el trabajador la asignó. */
  calfTag: string | null;
  notes: string | null;
}

/** Venta: operación financiera; el dispatcher exige confirmación explícita. */
export interface RegisterSaleIntent {
  action: AgentAction.REGISTER_SALE;
  animalTag: string;
  priceCop: number | null;
  buyer: string | null;
  saleDate: string | null;
  notes: string | null;
}

/** Falta información o el audio es ambiguo: pedir aclaración al usuario. */
export interface ClarificationIntent {
  action: AgentAction.CLARIFICATION;
  /** Pregunta corta y amable en español para reenviar por WhatsApp. */
  question: string;
}

/** No se reconoció ninguna intención del dominio. */
export interface UnknownIntent {
  action: AgentAction.UNKNOWN;
  reason: string;
}

export type AgentIntent =
  | RegisterWeightIntent
  | RegisterBirthIntent
  | RegisterSaleIntent
  | ClarificationIntent
  | UnknownIntent;

/** Identidad resuelta del remitente (zero-click). La produce IdentityResolver. */
export interface ResolvedIdentity {
  organizationId: string;
  /** Id del actor para auditoría (User.id o Worker.id). */
  actorId: string;
  actorType: 'USER' | 'WORKER';
  displayName: string;
  /** Teléfono normalizado en formato +E.164, p.ej. "+573001234567". */
  phone: string;
  /** Finca asociada al worker, si aplica (acota la búsqueda de animales). */
  farmId: string | null;
  /**
   * Rol RBAC del actor en la organización. Para un User es el rol de su
   * OrganizationUser; para un Worker (trabajador de campo) asumimos WORKER.
   * Las herramientas del chatbot usan este rol para autorizar cada acción.
   */
  role: UserRole;
}
