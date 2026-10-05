import { UserRole } from '@agrotech/shared';

/** Cómo se llama cada rol fuera del código. */
export const ROLE_LABELS: Record<UserRole, string> = {
  [UserRole.OWNER]: 'Dueño',
  [UserRole.VETERINARIAN]: 'Veterinario',
  [UserRole.FOREMAN]: 'Mayordomo',
  [UserRole.WORKER]: 'Trabajador',
  [UserRole.ACCOUNTANT]: 'Contador',
  [UserRole.READ_ONLY]: 'Solo consulta',
};
