import { UserRole } from '@agrotech/shared';

/**
 * Puente entre el RBAC del ERP (roles) y el modelo de permisos del motor
 * (cadenas tipo `dominio.accion`).
 *
 * Por qué no se cambió el ERP al modelo de permisos del motor: los roles ya
 * gobiernan los guards de TODA la API. Duplicar la autorización en dos modelos
 * distintos es la forma más segura de que un día diverjan y el bot autorice algo
 * que la web niega. Aquí se traduce en un solo sitio, y la fuente de verdad
 * sigue siendo el rol.
 */

/** Permisos concedidos a cada rol. `*` = todo (solo OWNER). */
const ROLE_PERMISSIONS: Record<UserRole, string[]> = {
  [UserRole.OWNER]: ['*'],
  [UserRole.ACCOUNTANT]: [
    'finance.read', 'finance.write',
    'sales.read', 'sales.write',
    'receivables.read', 'receivables.write',
    'purchases.read', 'purchases.write',
    'reports.read',
    'counterparties.read', 'counterparties.write',
    'supplies.read',
    'animals.read', 'analytics.read', 'farms.read',
    'workforce.read', 'partners.read',
  ],
  [UserRole.VETERINARIAN]: [
    'animals.read', 'animals.write',
    'health.read', 'health.write',
    'reproduction.read', 'reproduction.write',
    'weights.read', 'weights.write',
    'milk.read', 'genealogy.read', 'nutrition.read',
    'batches.read', 'traceability.read', 'peritajes.read',
    'analytics.read', 'farms.read', 'paddocks.read', 'rfid.read',
  ],
  [UserRole.FOREMAN]: [
    'animals.read', 'animals.write',
    'health.read', 'health.write',
    'reproduction.read', 'reproduction.write',
    'weights.read', 'weights.write',
    'milk.read', 'milk.write',
    'supplies.read', 'supplies.write',
    'paddocks.read', 'paddocks.write',
    'batches.read', 'batches.write',
    'workforce.read', 'workforce.write',
    'nutrition.read', 'nutrition.write',
    'sales.read', 'sales.write',
    'purchases.read', 'purchases.write',
    'genealogy.read', 'traceability.read', 'analytics.read',
    'farms.read', 'rfid.read', 'rfid.write',
    'notifications.read', 'counterparties.read', 'compliance.read',
  ],
  [UserRole.WORKER]: [
    'animals.read',
    'weights.read', 'weights.write',
    'milk.read', 'milk.write',
    'health.read',
    'reproduction.read', 'reproduction.write',
    'supplies.read',
    'paddocks.read', 'paddocks.write',
    'batches.read',
    'workforce.read',
    'nutrition.read',
    'notifications.read',
    'farms.read', 'rfid.read',
  ],
  // Solo lectura: TODO lo que termine en `.read`, nada más. Se expande abajo.
  [UserRole.READ_ONLY]: [],
};

/** Dominios que existen; alimenta la expansión de READ_ONLY. */
const DOMAINS = [
  'animals', 'health', 'reproduction', 'weights', 'milk', 'supplies',
  'paddocks', 'batches', 'workforce', 'nutrition', 'sales', 'purchases',
  'receivables', 'reports', 'finance', 'counterparties', 'genealogy',
  'traceability', 'analytics', 'farms', 'rfid', 'notifications',
  'peritajes', 'compliance', 'partners',
];

ROLE_PERMISSIONS[UserRole.READ_ONLY] = DOMAINS.map((d) => `${d}.read`);

/**
 * Permisos de un rol. OWNER recibe el comodín global del motor.
 *
 * Se devuelve una copia: el motor guarda el arreglo en el usuario resuelto y una
 * mutación accidental allí contaminaría a todos los usuarios del mismo rol.
 */
export function permissionsForRole(role: UserRole): string[] {
  return [...(ROLE_PERMISSIONS[role] ?? [])];
}

/**
 * Traduce la lista de roles de una herramienta al permiso que se le exige.
 *
 * Las herramientas existentes declaran `roles: UserRole[]`. El motor pide UN
 * permiso por acción pendiente, así que se deriva del dominio de la herramienta
 * y de si escribe o lee. `undefined` en la herramienta = cualquiera autenticado.
 */
export function permissionForTool(toolName: string, domain: string): string {
  return `${domain}.${isWriteTool(toolName) ? 'write' : 'read'}`;
}

/** Prefijos verbales que delatan una escritura en los nombres en español. */
const WRITE_PREFIXES = [
  'registrar', 'crear', 'actualizar', 'editar', 'eliminar', 'borrar',
  'confirmar', 'anular', 'cancelar', 'mover', 'asignar', 'aplicar',
  'abonar', 'pagar', 'cerrar', 'marcar', 'agregar', 'añadir', 'descontar',
];

export function isWriteTool(toolName: string): boolean {
  return WRITE_PREFIXES.some((p) => toolName.startsWith(p));
}
