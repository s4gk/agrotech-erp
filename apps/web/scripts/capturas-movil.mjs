/**
 * Capturas de la app móvil para comparar con las maquetas de docs/diseno-movil.
 *
 * Solo LEE: entra con la cuenta demo y recorre pantallas. No crea, edita ni
 * borra nada (el API detrás es el de producción).
 *
 *   node apps/web/scripts/capturas-movil.mjs [ancho] [carpeta] [pantalla...]
 *
 * BASE (por defecto http://127.0.0.1:5192) apunta al vite dev de la rama.
 */
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import { execSync } from 'node:child_process';
import path from 'node:path';

const BASE = process.env.BASE ?? 'http://127.0.0.1:5192';
const ANCHO = Number(process.argv[2] ?? 390);
const ALTO = ANCHO < 768 ? 844 : 800;
const SALIDA = process.argv[3] ?? 'docs/diseno-movil/capturas';
const SOLO = process.argv.slice(4);
const PAGINA_COMPLETA = process.env.FULL === '1';

mkdirSync(SALIDA, { recursive: true });

// Chromium: el que ya haya en la caché de Playwright, o CHROME=/ruta.
const CHROME = process.env.CHROME ?? execSync('ls -d $HOME/.cache/ms-playwright/chromium-*/chrome-linux*/chrome 2>/dev/null | tail -1').toString().trim();
const browser = await chromium.launch({ executablePath: CHROME || undefined, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
const ctx = await browser.newContext({
  viewport: { width: ANCHO, height: ALTO },
  deviceScaleFactor: ANCHO < 768 ? 2 : 1,
  locale: 'es-CO',
  timezoneId: 'America/Bogota',
});
const page = await ctx.newPage();

async function esperar() {
  await page.waitForLoadState('networkidle').catch(() => {});
  // El botón flotante de React Query Devtools (solo en dev) tapa la barra.
  await page.addStyleTag({ content: '.tsqd-parent-container{display:none!important}' }).catch(() => {});
  await page.waitForTimeout(900);
}

async function foto(nombre) {
  await page.screenshot({ path: path.join(SALIDA, `${nombre}.png`), fullPage: PAGINA_COMPLETA });
  // De paso se mide si algo se sale de lado (lo que se desplaza a propósito,
  // como las pastillas, tiene overflow-x propio y no cuenta).
  const desborda = await page.evaluate(() => {
    const m = document.querySelector('main') ?? document.documentElement;
    return m.scrollWidth > m.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1;
  });
  console.log(desborda ? '✗ desborda de lado:' : '✓', nombre);
  // El <main> es el que se desplaza (no la página): SCROLL=1 saca una segunda
  // captura más abajo para ver el resto de la pantalla.
  if (process.env.SCROLL === '1') {
    const movio = await page.evaluate(() => {
      const m = document.querySelector('main');
      if (!m || m.scrollHeight <= m.clientHeight) return false;
      m.scrollTop = m.clientHeight - 160;
      return true;
    });
    if (movio) {
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(SALIDA, `${nombre}-2.png`) });
      await page.evaluate(() => document.querySelector('main')?.scrollTo(0, 0));
    }
  }
}

const quiere = (n) => SOLO.length === 0 || SOLO.includes(n);

// Navegación dentro de la SPA, sin recargar. Con una recarga, en dev, el
// StrictMode de React dispara dos /auth/refresh seguidos; el segundo llega con
// el token ya rotado, el API lo rechaza y la sesión se cae a /login.
async function ir(ruta) {
  await page.evaluate((r) => {
    window.history.pushState({}, '', r);
    window.dispatchEvent(new PopStateEvent('popstate'));
  }, ruta);
  await esperar();
}

// Entrar
await page.goto(`${BASE}/login`);
await esperar();
if (quiere('login')) await foto('login');
await page.fill('input[type=email]', 'demo@agrotech.co');
await page.fill('input[type=password]', 'Demo2026!');
await page.click('button[type=submit]');
await page.waitForURL(/dashboard|farms|onboarding/, { timeout: 20000 });
await esperar();

// Finca activa y un animal para la ficha (se leen del API con el token vigente)
const farmId = await page.evaluate(() => JSON.parse(localStorage.getItem('agrotech-auth') ?? '{}')?.state?.currentFarmId);
const RUTAS = [
  ['panel', '/dashboard'],
  ['animales', `/farms/${farmId}/animals`],
  ['tareas', `/farms/${farmId}/tasks`],
  ['ordeno', `/farms/${farmId}/milk`],
  ['ventas', '/sales'],
  ['rfid', `/farms/${farmId}/rfid/scan`],
  ['rfid-tablero', `/farms/${farmId}/rfid`],
  ['mapa', `/farms/${farmId}/map`],
];

for (const [nombre, ruta] of RUTAS) {
  if (!quiere(nombre)) continue;
  await ir(ruta);
  await foto(nombre);
}

if (quiere('ficha')) {
  // La primera vaca de la lista (las filas son clicables, no enlaces). Se
  // busca una hembra en ordeño si hay, que es la que muestra más cosas.
  await ir(`/farms/${farmId}/animals`);
  await page.locator('[data-index="0"]').click();
  await page.waitForURL(/\/animals\/[^/]+$/, { timeout: 10000 });
  await esperar();
  await foto('ficha');
}

if (quiere('mapa-potrero')) {
  // El mapa con la ficha de un potrero abierta (toca el primer rótulo).
  await ir(`/farms/${farmId}/map`);
  await page.waitForTimeout(1500);
  const rotulo = page.locator('.agro-paddock-label').first();
  if (await rotulo.count()) {
    await rotulo.click();
    await page.waitForTimeout(1800);
    await foto('mapa-potrero');
  }
}

if (ANCHO < 768 && quiere('mas')) {
  await ir('/mas');
  await foto('mas');
}

if (ANCHO < 768 && quiere('registro')) {
  await ir('/dashboard');
  await page.getByRole('button', { name: 'Registrar algo' }).click();
  await page.waitForTimeout(600);
  await foto('registro');
}

await browser.close();
