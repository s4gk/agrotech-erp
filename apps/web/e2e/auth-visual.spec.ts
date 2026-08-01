import { test, expect } from '@playwright/test';
import { USERS, login } from './fixtures';

const SHOTS = 'e2e/__screenshots__';

test.describe('Auth — render y flujo de recuperación', () => {
  test('login renderiza y autentica al OWNER → dashboard', async ({ page }) => {
    await page.goto('/login');
    await expect(page.getByRole('heading', { name: '¡Bienvenido de nuevo!' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Olvidaste tu contraseña/ })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/login.png`, fullPage: true });

    await login(page, USERS.owner);
    await page.screenshot({ path: `${SHOTS}/dashboard-owner.png`, fullPage: true });
  });

  test('forgot-password renderiza y muestra confirmación anti-enumeración', async ({ page }) => {
    await page.goto('/forgot-password');
    await expect(
      page.getByRole('heading', { name: '¿Olvidaste tu contraseña?' }),
    ).toBeVisible();
    await page.getByPlaceholder('juan@finca.co').fill('cualquiera@test.local');
    await page.screenshot({ path: `${SHOTS}/forgot-form.png`, fullPage: true });

    await page.getByRole('button', { name: /Enviar enlace/ }).click();
    // El backend siempre responde 200; la UI muestra "Revisa tu correo" sin confirmar existencia.
    await expect(page.getByRole('heading', { name: 'Revisa tu correo' })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/forgot-sent.png`, fullPage: true });
  });

  test('reset-password SIN token muestra enlace inválido', async ({ page }) => {
    await page.goto('/reset-password');
    await expect(page.getByRole('heading', { name: 'Enlace inválido' })).toBeVisible();
    await expect(page.getByRole('link', { name: /Solicitar nuevo enlace/ })).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/reset-no-token.png`, fullPage: true });
  });

  test('reset-password CON token renderiza el formulario y valida coincidencia', async ({
    page,
  }) => {
    await page.goto('/reset-password?token=deadbeefdeadbeefdeadbeefdeadbeef');
    await expect(
      page.getByRole('heading', { name: 'Crea tu nueva contraseña' }),
    ).toBeVisible();

    // Confirmación distinta → error de validación client-side (no llega al backend).
    await page.getByPlaceholder('••••••••').first().fill('BrandNew456');
    await page.locator('input[type="password"]').last().fill('Distinta999');
    await page.getByRole('button', { name: 'Cambiar contraseña' }).click();
    await expect(page.getByText('Las contraseñas no coinciden')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/reset-form.png`, fullPage: true });
  });
});
