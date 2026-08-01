import { Page, expect } from '@playwright/test';

/**
 * Usuarios de prueba sembrados en la org desechable "E2E Visual Test SAS".
 * Si se re-siembran, mantener estas credenciales sincronizadas con el SQL.
 */
export const USERS = {
  owner: { email: 'e2e-owner@test.local', password: 'Owner12345', role: 'OWNER' },
  accountant: { email: 'e2e-acct@test.local', password: 'Acct12345', role: 'ACCOUNTANT' },
  readOnly: { email: 'e2e-view@test.local', password: 'View12345', role: 'READ_ONLY' },
} as const;

/** Inicia sesión por la UI real y espera a aterrizar en el dashboard. */
export async function login(page: Page, user: { email: string; password: string }) {
  await page.goto('/login');
  await page.getByPlaceholder('juan@finca.co').fill(user.email);
  await page.getByPlaceholder('••••••••').fill(user.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/dashboard', { timeout: 20_000 });
  await expect(page).toHaveURL(/\/dashboard/);
}
