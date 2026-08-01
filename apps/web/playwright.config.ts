import { defineConfig, devices } from '@playwright/test';

/**
 * E2E de verificación VISUAL contra el build de producción ya servido por PM2
 * en :4173 (no levantamos webServer; la app real corre fuera). Valida lo que
 * curl no puede: render de páginas, RBAC en la navegación, guards de ruta y
 * carga diferida (lazy) al navegar.
 *
 * Requiere usuarios sembrados (ver e2e/fixtures.ts) y la app viva.
 */
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: 0,
  workers: 1,
  reporter: [['list'], ['html', { open: 'never', outputFolder: 'playwright-report' }]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? 'http://127.0.0.1:4173',
    headless: true,
    screenshot: 'only-on-failure',
    trace: 'on-first-retry',
    actionTimeout: 15_000,
    navigationTimeout: 20_000,
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
});
