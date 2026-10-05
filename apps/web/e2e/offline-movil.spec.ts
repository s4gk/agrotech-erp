import { test, expect, type Page, type Route } from '@playwright/test';

/**
 * Trabajo sin señal en un teléfono (390 px).
 *
 * El navegador se pone en offline de verdad (`context.setOffline`), se apunta
 * como lo haría el ganadero, se vuelve a línea y se comprueba que la cola se
 * vació y que lo que llegó al servidor lleva su `clientRequestId`.
 *
 * Las ESCRITURAS se interceptan (page.route) y se contestan como lo haría el
 * API nuevo: así la prueba no deja datos en ninguna base —el proxy de
 * desarrollo apunta a producción— y funciona aunque el API desplegado todavía
 * no tenga los cambios de esta rama. Entrar y leer sí van al API real, con la
 * cuenta demo.
 *
 *   E2E_BASE_URL=http://127.0.0.1:5191 pnpm --filter web e2e e2e/offline-movil.spec.ts
 */

const DEMO = {
  email: process.env.E2E_DEMO_EMAIL ?? 'demo@agrotech.co',
  password: process.env.E2E_DEMO_PASSWORD ?? 'Demo2026!',
};

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

async function entrar(page: Page) {
  await page.goto('/login');
  await page.getByPlaceholder('juan@finca.co').fill(DEMO.email);
  await page.getByPlaceholder('••••••••').fill(DEMO.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/dashboard', { timeout: 30_000 });
  // Con Vite de desarrollo cada pantalla diferida (lazy) se baja al abrirla:
  // si se corta la red antes, la pantalla falla por el módulo, no por la cola.
  // En producción el service worker ya las tiene; aquí se espera a que bajen.
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('button', { name: 'Registrar algo' })).toBeVisible();
}

/** Navegación dentro de la app (sin recargar: la cookie de refresh no vive en http). */
async function irA(page: Page, path: string) {
  await page.evaluate((p) => {
    history.pushState({}, '', p);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

/** Lo que hace el ganadero antes de salir: bajar la finca al teléfono. */
async function descargarFinca(page: Page) {
  await irA(page, '/pendientes');
  await page.getByRole('button', { name: /Descargar ahora/ }).click();
  await expect(page.getByTestId('ultima-descarga')).toContainText('Última descarga', { timeout: 60_000 });
}

async function colaEnElNavegador(page: Page): Promise<unknown[]> {
  return page.evaluate(
    () =>
      new Promise<unknown[]>((res) => {
        const r = indexedDB.open('keyval-store');
        r.onsuccess = () => {
          const g = r.result.transaction('keyval').objectStore('keyval').get('agrotech-sync-queue');
          g.onsuccess = () => res((g.result as unknown[]) ?? []);
        };
      }),
  );
}

interface Escritura {
  method: string;
  path: string;
  body: Record<string, unknown>;
}

/** Contesta escrituras como el API nuevo y las anota en orden. */
async function interceptarEscrituras(page: Page, rutas: RegExp, responder: (e: Escritura) => unknown) {
  const vistas: Escritura[] = [];
  await page.route(rutas, async (route: Route) => {
    const req = route.request();
    if (req.method() === 'GET') return route.continue();
    const e: Escritura = {
      method: req.method(),
      path: new URL(req.url()).pathname,
      body: (req.postDataJSON() as Record<string, unknown>) ?? {},
    };
    vistas.push(e);
    await route.fulfill({
      status: req.method() === 'POST' ? 201 : 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: responder(e) }),
    });
  });
  return vistas;
}

test('pesaje sin señal: se encola, vuelve la señal y la cola se vacía', async ({ page, context }) => {
  const escrituras = await interceptarEscrituras(page, /\/api\/v1\/weights$/, () => ({
    gmd: null,
    previousWeight: null,
  }));
  await entrar(page);
  await descargarFinca(page);

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Registrar algo' }).click();
  await page.getByRole('button', { name: /Pesaje/ }).click();
  await page.getByLabel('Buscar animal').fill('0');
  await page.locator('[role=dialog] button').filter({ hasText: /\d/ }).first().click();
  await page.locator('[role=dialog] input[type=number]').first().fill('321');
  await page.getByRole('button', { name: 'Guardar' }).click();

  await expect(page.getByText(/Guardado sin señal/).first()).toBeVisible();
  await expect(page.getByTestId('sync-status')).toContainText('1 cambio');
  expect(escrituras).toHaveLength(0);
  expect(await colaEnElNavegador(page)).toHaveLength(1);

  await context.setOffline(false);
  await expect(page.getByTestId('sync-status')).toContainText('sincronizados', { timeout: 30_000 });
  expect(await colaEnElNavegador(page)).toHaveLength(0);
  expect(escrituras).toHaveLength(1);
  expect(escrituras[0]?.body).toMatchObject({ weightKg: 321 });
  expect(String(escrituras[0]?.body.clientRequestId)).toMatch(/^[0-9a-f-]{36}$/);
});

test('turno de ordeño abierto SIN señal: la apertura sube antes que los litros', async ({ page, context }) => {
  const escrituras = await interceptarEscrituras(page, /\/api\/v1\/milk\/sessions/, (e) =>
    // La apertura devuelve el turno con el id que mandó el teléfono.
    e.path.endsWith('/milk/sessions') ? { id: e.body.id, status: 'OPEN' } : { totalLiters: 9, cowsMilked: 1 },
  );
  await entrar(page);
  await descargarFinca(page);

  await context.setOffline(true);
  await page.getByRole('button', { name: 'Registrar algo' }).click();
  await page.getByRole('button', { name: /Ordeño/ }).click();
  await page.getByLabel('Buscar animal').fill('0');
  await page.locator('[role=dialog] button').filter({ hasText: /\d/ }).first().click();
  await page.locator('[role=dialog] input[type=number]').first().fill('9');
  // Un turno que seguro no existe: tercer ordeño de hace dos años.
  await page.locator('[role=dialog] select').first().selectOption('THIRD');
  await page.locator('[role=dialog] input[type=date]').fill('2024-01-01');
  await page.getByRole('button', { name: 'Guardar' }).click();
  await expect(page.getByText(/Guardado sin señal/).first()).toBeVisible();

  const cola = (await colaEnElNavegador(page)) as { endpoint: string }[];
  expect(cola.map((w) => w.endpoint)[0]).toBe('/milk/sessions');
  expect(cola[1]?.endpoint).toMatch(/^\/milk\/sessions\/[0-9a-f-]{36}\/records$/);

  await context.setOffline(false);
  await expect.poll(async () => (await colaEnElNavegador(page)).length, { timeout: 30_000 }).toBe(0);
  const apertura = escrituras[0];
  expect(apertura?.path).toBe('/api/v1/milk/sessions');
  expect(escrituras[1]?.path).toBe(`/api/v1/milk/sessions/${String(apertura?.body.id)}/records`);
});

test('Pendientes muestra lo que falta y deja descargar la finca', async ({ page }) => {
  await entrar(page);
  await irA(page, '/pendientes');
  await expect(page.getByRole('heading', { name: 'Trabajo sin señal' })).toBeVisible();
  await expect(page.getByText('Todo está subido')).toBeVisible();
  await page.getByRole('button', { name: /Descargar ahora/ }).click();
  await expect(page.getByTestId('ultima-descarga')).toContainText('Última descarga', { timeout: 60_000 });
  // Sin desborde lateral a 390 px.
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(ancho).toBeLessThanOrEqual(390);
});
