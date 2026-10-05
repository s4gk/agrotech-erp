import { test, expect, type Page, type Route } from '@playwright/test';

/**
 * Trabajo de campo con el lector RFID en un teléfono (390 px), SIN señal.
 *
 * El lector USB/Bluetooth es un teclado (HID): aquí se simula igual, tecleando
 * el EPC de un tirón y Enter. Se descarga la finca, se corta la red de verdad
 * (`context.setOffline`) y se hace:
 *  1. un pesaje en serie de dos animales (lectura → peso → Enter → siguiente);
 *  2. el inventario de un potrero (presentes, faltante, sobrante, sin dueño)
 *     y se guarda el conteo;
 * y al volver la señal se comprueba que todo subió con su clientRequestId.
 *
 * Las ESCRITURAS se interceptan (page.route): el proxy de desarrollo apunta a
 * producción y la prueba no debe dejar datos. El índice de chapetas también se
 * intercepta: el endpoint es de esta rama y el API desplegado aún no lo tiene;
 * se arma con los animales reales de la cuenta demo (chapetas E-1xx → EPC).
 *
 *   E2E_BASE_URL=http://127.0.0.1:5195 pnpm --filter web e2e e2e/campo-movil.spec.ts
 */

const DEMO = {
  email: process.env.E2E_DEMO_EMAIL ?? 'demo@agrotech.co',
  password: process.env.E2E_DEMO_PASSWORD ?? 'Demo2026!',
};
const CAPTURAS = '../../docs/diseno-movil/capturas';

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

interface AnimalApi {
  id: string;
  name: string | null;
  officialTag: string | null;
  privateTag: string | null;
  sex: string;
  isActive: boolean;
  paddock: { id: string; name: string } | null;
}

/** EPC de 15 dígitos (país 170) a partir de la chapeta escrita «E-103». */
const epcDe = (a: AnimalApi) =>
  `170000000000${(a.privateTag ?? a.officialTag ?? '').replace(/\D/g, '').padStart(3, '0')}`;

async function entrar(page: Page) {
  await page.goto('/login');
  await page.getByPlaceholder('juan@finca.co').fill(DEMO.email);
  await page.getByPlaceholder('••••••••').fill(DEMO.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/dashboard', { timeout: 30_000 });
  await page.waitForLoadState('networkidle');
  await expect(page.getByRole('button', { name: 'Registrar algo' })).toBeVisible();
}

async function irA(page: Page, path: string) {
  await page.evaluate((p) => {
    history.pushState({}, '', p);
    dispatchEvent(new PopStateEvent('popstate'));
  }, path);
}

/**
 * Lo que manda un lector HID: los dígitos de un tirón y Enter, como teclas
 * sobre lo que tenga el foco. Se disparan dentro de la página y no con
 * `page.keyboard`: un lector real escribe a ~5 ms por tecla, y el teclado de
 * Playwright en una máquina cargada pasa de los 35 ms que separan una ráfaga
 * del lector de alguien tecleando (la lectura se perdía a ratos).
 */
async function leerChapeta(page: Page, epc: string) {
  await page.evaluate((digitos) => {
    const destino = document.activeElement ?? document.body;
    for (const key of [...digitos, 'Enter']) {
      destino.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
    }
  }, epc);
}

async function colaEnElNavegador(
  page: Page,
): Promise<{ endpoint: string; payload: Record<string, unknown> }[]> {
  return page.evaluate(
    () =>
      new Promise<{ endpoint: string; payload: Record<string, unknown> }[]>((res) => {
        const r = indexedDB.open('keyval-store');
        r.onsuccess = () => {
          const g = r.result.transaction('keyval').objectStore('keyval').get('agrotech-sync-queue');
          g.onsuccess = () => res((g.result as never[]) ?? []);
        };
      }),
  );
}

interface Escritura {
  path: string;
  body: Record<string, unknown>;
}

/**
 * Intercepta las escrituras de esta prueba (contestando como el API nuevo) y
 * el índice de chapetas. Devuelve lo escrito y el hato de la cuenta demo.
 */
async function prepararRutas(page: Page) {
  const escrituras: Escritura[] = [];
  const hato: AnimalApi[] = [];
  await page.route(
    /\/api\/v1\/(weights|rfid\/reads|rfid\/inventory-counts)$/,
    async (route: Route) => {
      const req = route.request();
      if (req.method() === 'GET') return route.continue();
      const body = (req.postDataJSON() as Record<string, unknown>) ?? {};
      escrituras.push({ path: new URL(req.url()).pathname, body });
      await route.fulfill({
        status: 201,
        contentType: 'application/json',
        body: JSON.stringify({ data: { id: body.id ?? 'x', gmd: null, previousWeight: null } }),
      });
    },
  );
  await page.route(/\/api\/v1\/rfid\/tags\/index/, async (route: Route) => {
    const req = route.request();
    const farmId = new URL(req.url()).searchParams.get('farmId');
    let animales: AnimalApi[];
    try {
      const r = await page.request.get(`/api/v1/farms/${farmId}/animals?limit=200`, {
        headers: { authorization: (await req.headerValue('authorization')) ?? '' },
      });
      animales = ((await r.json()) as { data: { data: AnimalApi[] } }).data.data.filter(
        (a) => a.isActive && /^E-\d+$/.test(a.privateTag ?? a.officialTag ?? ''),
      );
    } catch {
      return; // la prueba ya terminó y se cerró el navegador
    }
    hato.splice(0, hato.length, ...animales);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ data: animales.map((a) => ({ epc: epcDe(a), animalId: a.id })) }),
    });
  });
  return { escrituras, hato };
}

async function descargarFinca(page: Page) {
  await irA(page, '/pendientes');
  await page.getByRole('button', { name: /Descargar ahora/ }).click();
  await expect(page.getByTestId('ultima-descarga')).toContainText('Última descarga', {
    timeout: 60_000,
  });
  // El aviso de «Finca descargada» taparía las capturas.
  const cerrar = page.getByRole('button', { name: 'Cerrar aviso' });
  if (await cerrar.count()) await cerrar.first().click();
}

async function farmIdActual(page: Page): Promise<string> {
  await page.getByRole('link', { name: 'Hato' }).click();
  await page.waitForURL(/\/farms\/[0-9a-f-]{36}\/animals/);
  return /\/farms\/([0-9a-f-]{36})\//.exec(page.url())![1]!;
}

test('pesaje en serie e inventario de un potrero, sin señal', async ({ page, context }) => {
  test.setTimeout(180_000);
  const { escrituras, hato } = await prepararRutas(page);
  await entrar(page);
  const farmId = await farmIdActual(page);
  await descargarFinca(page);
  expect(hato.length).toBeGreaterThan(5);

  // Abrir el lector con señal: en desarrollo Vite baja el módulo al abrirlo.
  await irA(page, `/farms/${farmId}/rfid/scan`);
  await expect(page.getByRole('tab', { name: 'Pesaje' })).toBeVisible();
  await page.waitForLoadState('networkidle');

  await context.setOffline(true);

  // ── 1. Pesaje en serie de dos animales ──
  const ceiba = hato.filter((a) => a.paddock?.name === 'La Ceiba');
  expect(ceiba.length).toBeGreaterThanOrEqual(4);
  const [v1, v2] = ceiba;
  await page.getByRole('tab', { name: 'Pesaje' }).click();
  await expect(page.getByText('Lea la chapeta del primer animal.')).toBeVisible();

  await leerChapeta(page, epcDe(v1!));
  const peso = page.getByLabel('Peso en kilos');
  await expect(peso).toBeFocused();
  await page.keyboard.type('321', { delay: 60 });
  await page.keyboard.press('Enter');
  await expect(page.getByText('Listo para el siguiente animal.')).toBeVisible();

  await leerChapeta(page, epcDe(v2!));
  await expect(peso).toBeFocused();
  await page.keyboard.type('298,5', { delay: 60 });
  await page.keyboard.press('Enter');

  const tanda = page.getByRole('list', { name: 'Pesados en esta tanda' });
  await expect(tanda.getByRole('listitem')).toHaveCount(2);
  await expect(tanda).toContainText('298,5 kg');
  // «N por subir» en el encabezado del lector y el punto en «Más».
  await expect(page.getByTestId('rfid-por-subir')).toContainText('por subir');
  await expect(page.getByTestId('mas-por-subir')).toBeVisible();
  // Con una lectura abierta para la captura: el campo grande del peso.
  await leerChapeta(page, epcDe(ceiba[2]!));
  await expect(peso).toBeFocused();
  await page.keyboard.type('305', { delay: 60 });
  await page.screenshot({ path: `${CAPTURAS}/rfid-pesaje.jpg`, type: 'jpeg', quality: 80 });
  await page.keyboard.press('Escape');

  const pesajes = (await colaEnElNavegador(page)).filter((w) => w.endpoint === '/weights');
  expect(pesajes.slice(0, 2).map((w) => [w.payload.animalId, w.payload.weightKg])).toEqual([
    [v1!.id, 321],
    [v2!.id, 298.5],
  ]);

  // ── 2. Inventario de La Ceiba ──
  await page.getByRole('tab', { name: 'Inventario' }).click();
  await page.getByRole('button', { name: /La Ceiba/ }).click();
  await expect(page.getByTestId('inventario-cuenta')).toContainText(`0 de ${ceiba.length}`);

  const presentes = ceiba.slice(0, ceiba.length - 1);
  for (const a of presentes) {
    await leerChapeta(page, epcDe(a));
    await page.waitForTimeout(450); // fuera del anti-rebote del lector
  }
  await leerChapeta(page, epcDe(presentes[0]!)); // la misma oreja otra vez: no cuenta doble
  await page.waitForTimeout(450);
  const deOtroPotrero = hato.find((a) => a.paddock && a.paddock.name !== 'La Ceiba')!;
  await leerChapeta(page, epcDe(deOtroPotrero));
  await page.waitForTimeout(450);
  await leerChapeta(page, '170000000099999'); // chapeta sin dueño

  await expect(page.getByTestId('inventario-cuenta')).toContainText(
    `${presentes.length} de ${ceiba.length}`,
  );
  await expect(page.getByText('Faltan 1')).toBeVisible();
  await expect(page.getByText('Sobran 1')).toBeVisible();
  await expect(page.getByText('Sin dueño 1')).toBeVisible();
  await page.screenshot({ path: `${CAPTURAS}/rfid-inventario.jpg`, type: 'jpeg', quality: 80 });
  await page.getByRole('tab', { name: /Sobran/ }).click();
  await expect(page.getByText(`potrero ${deOtroPotrero.paddock!.name}`)).toBeVisible();
  await page.screenshot({
    path: `${CAPTURAS}/rfid-inventario-sobran.jpg`,
    type: 'jpeg',
    quality: 80,
  });
  await page.getByRole('tab', { name: /Sin dueño/ }).click();
  await expect(page.getByText('170000000099999')).toBeVisible();

  await page.getByRole('button', { name: 'Terminar conteo' }).click();
  await page.getByRole('button', { name: 'Guardar conteo' }).click();
  await expect(page.getByText(/Conteo guardado sin señal/)).toBeVisible();
  await page.screenshot({
    path: `${CAPTURAS}/rfid-inventario-guardado.jpg`,
    type: 'jpeg',
    quality: 80,
  });

  const conteo = (await colaEnElNavegador(page)).find(
    (w) => w.endpoint === '/rfid/inventory-counts',
  );
  expect(conteo?.payload).toMatchObject({
    farmId,
    paddockId: ceiba[0]!.paddock!.id,
    expectedCount: ceiba.length,
    missingAnimalIds: [ceiba[ceiba.length - 1]!.id],
    extraAnimalIds: [deOtroPotrero.id],
    unknownEpcs: ['170000000099999'],
  });
  expect(escrituras).toHaveLength(0);

  // ── Vuelve la señal: todo sube con su clientRequestId ──
  await context.setOffline(false);
  await expect
    .poll(async () => (await colaEnElNavegador(page)).length, { timeout: 30_000 })
    .toBe(0);
  const subidas = escrituras.filter((e) => e.path !== '/api/v1/rfid/reads');
  expect(subidas.map((e) => e.path)).toEqual([
    '/api/v1/weights',
    '/api/v1/weights',
    '/api/v1/rfid/inventory-counts',
  ]);
  for (const e of escrituras) expect(String(e.body.clientRequestId)).toMatch(/^[0-9a-f-]{36}$/);
  await expect(page.getByTestId('mas-por-subir')).toHaveCount(0);
});

test('ficha en el celular: pestañas Salud y Reproducción, también sin señal', async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  const { hato } = await prepararRutas(page);
  await entrar(page);
  const farmId = await farmIdActual(page);
  await descargarFinca(page);
  const vaca = hato.find((a) => a.sex === 'FEMALE' && a.paddock?.name === 'La Ceiba')!;

  // Con señal: se abre la ficha y las pestañas (quedan guardadas en el teléfono).
  await irA(page, `/farms/${farmId}/animals/${vaca.id}`);
  await page.getByRole('tab', { name: 'Salud' }).click();
  await expect(page.getByLabel('Retiros')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.screenshot({
    path: `${CAPTURAS}/ficha-salud.jpg`,
    type: 'jpeg',
    quality: 80,
    fullPage: true,
  });
  await page.getByRole('tab', { name: 'Reproducción' }).click();
  await expect(page.getByLabel('Situación reproductiva')).toBeVisible();
  await page.waitForLoadState('networkidle');
  await page.screenshot({
    path: `${CAPTURAS}/ficha-reproduccion.jpg`,
    type: 'jpeg',
    quality: 80,
    fullPage: true,
  });

  // Sin señal, otra hembra que NUNCA se abrió: la ficha sale del hato descargado.
  await context.setOffline(true);
  const otra = hato.find((a) => a.sex === 'FEMALE' && a.id !== vaca.id)!;
  await irA(page, `/farms/${farmId}/animals/${otra.id}`);
  await expect(page.getByRole('tab', { name: 'Salud' })).toBeVisible();
  await page.getByRole('tab', { name: 'Salud' }).click();
  await expect(page.getByText(/esta ficha no se había abierto/)).toBeVisible();
  await page.screenshot({
    path: `${CAPTURAS}/ficha-salud-sin-senal.jpg`,
    type: 'jpeg',
    quality: 80,
    fullPage: true,
  });

  // Y la que sí se abrió conserva su historia sin señal.
  await irA(page, `/farms/${farmId}/animals/${vaca.id}`);
  await page.getByRole('tab', { name: 'Reproducción' }).click();
  await expect(page.getByLabel('Situación reproductiva')).toBeVisible();
  await expect(page.getByText(/esta ficha no se había abierto/)).toHaveCount(0);
  const ancho = await page.evaluate(() => document.documentElement.scrollWidth);
  expect(ancho).toBeLessThanOrEqual(390);
});
