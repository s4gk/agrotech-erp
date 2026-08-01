import { test, expect, Page } from '@playwright/test';
import { USERS, login } from './fixtures';

const SHOTS = 'e2e/__screenshots__';

/** Locator del enlace de navegación por su href (robusto ante cambios de texto). */
const navLink = (page: Page, href: string) => page.locator(`a[href="${href}"]`);

test.describe('RBAC — visibilidad de navegación y guards de ruta', () => {
  test('OWNER ve TODOS los módulos restringidos', async ({ page }) => {
    await login(page, USERS.owner);
    await expect(navLink(page, '/finance')).toBeVisible();
    await expect(navLink(page, '/partners')).toBeVisible();
    await expect(navLink(page, '/compliance')).toBeVisible();
    await expect(navLink(page, '/security')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/nav-owner.png`, fullPage: true });
  });

  test('ACCOUNTANT ve Finanzas/Socios pero NO Cumplimiento/Seguridad', async ({ page }) => {
    await login(page, USERS.accountant);
    await expect(navLink(page, '/finance')).toBeVisible();
    await expect(navLink(page, '/partners')).toBeVisible();
    await expect(navLink(page, '/compliance')).toHaveCount(0);
    await expect(navLink(page, '/security')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/nav-accountant.png`, fullPage: true });

    // Guard de ruta: entrar directo a /security (solo OWNER) → 403 amigable.
    await page.goto('/security');
    await expect(page.getByText('No tienes acceso a esta sección')).toBeVisible();
    await page.screenshot({ path: `${SHOTS}/guard-accountant-security.png`, fullPage: true });
  });

  test('READ_ONLY no ve ninguno de los módulos restringidos', async ({ page }) => {
    await login(page, USERS.readOnly);
    await expect(navLink(page, '/finance')).toHaveCount(0);
    await expect(navLink(page, '/partners')).toHaveCount(0);
    await expect(navLink(page, '/compliance')).toHaveCount(0);
    await expect(navLink(page, '/security')).toHaveCount(0);
    await page.screenshot({ path: `${SHOTS}/nav-readonly.png`, fullPage: true });

    // Guard de ruta: entrar directo a /finance (no es FINANCE_ROLES) → 403 amigable.
    await page.goto('/finance');
    await expect(page.getByText('No tienes acceso a esta sección')).toBeVisible();
  });
});

test.describe('Lazy-load — chunks diferidos al navegar', () => {
  test('Analytics (chunk recharts) carga y renderiza al navegar', async ({ page }) => {
    await login(page, USERS.owner);
    // Capturamos la red para confirmar que el chunk diferido se pide AL navegar,
    // no en el arranque (prueba directa del code-splitting).
    const analyticsChunk = page.waitForResponse(
      (r) => /AnalyticsPage-.*\.js/.test(r.url()) && r.status() === 200,
      { timeout: 20_000 },
    );
    await navAndGo(page, '/analytics');
    await analyticsChunk;
    await expect(page).toHaveURL(/\/analytics/);
    await page.screenshot({ path: `${SHOTS}/lazy-analytics.png`, fullPage: true });
  });
});

/** Navega usando el link del nav si existe; si no, va por URL. */
async function navAndGo(page: Page, href: string) {
  const link = page.locator(`a[href="${href}"]`).first();
  if (await link.count()) await link.click();
  else await page.goto(href);
}
