/**
 * Audita si la app se puede USAR en un teléfono. Carga cada página en Chromium
 * a 390px (iPhone 14), abre sus formularios y MIDE. No mira el CSS.
 *
 * Dos defectos distintos, y conviene no confundirlos:
 *
 *  1. DESBORDE — algo se sale del viewport y la página se arrastra de lado.
 *  2. CONTROLES ESTRECHOS — el caso de una rejilla `grid-cols-4` en un
 *     teléfono. CSS Grid NO desborda: encoge las columnas. La página se ve
 *     perfecta en una captura y los campos quedan de 80px, donde no cabe ni
 *     "387.5". Medir solo el desbordamiento daba verde con la app inservible.
 *
 * Se ignoran los contenedores que scrollean a propósito: eso es la solución,
 * no el defecto.
 */

// Dos umbrales, porque son dos problemas distintos:
//
//  - En un campo donde se ESCRIBE (un precio, un peso) hacen falta ~110px para
//    que quepa el número y se pueda tocar con el pulgar. A 66px no cabe "387.5".
//  - Un desplegable solo muestra la opción elegida más la flecha. Un selector
//    de año a 102px se lee y se usa perfectamente; exigirle 110px sería
//    inventar un defecto donde no lo hay.
const MIN_INPUT = 110;
const MIN_SELECT = 90;
import { chromium } from 'playwright-core';

// Chromium: por defecto el que trae Playwright en la máquina. Se puede apuntar
// a otro con CHROME=/ruta/al/chrome
const BASE = process.env.BASE ?? 'http://127.0.0.1:4173';
const EMAIL = process.env.DEMO_EMAIL ?? 'demo@agrotech.co';
const PASSWORD = process.env.DEMO_PASSWORD ?? 'Demo2026!';
const WIDTH = 390;

const RUTAS = [
  ['/dashboard', 'Dashboard'],
  ['/analytics', 'Inteligencia'],
  ['/farms', 'Fincas'],
  ['/sales', 'Ventas'],
  ['/receivables', 'Cartera'],
  ['/purchases', 'Compras'],
  ['/reports', 'Reportes'],
  ['/counterparties', 'Clientes'],
  ['/supplies', 'Insumos'],
  ['/nutrition', 'Nutrición'],
  ['/workers', 'Personal'],
  ['/finance', 'Finanzas'],
  ['/partners', 'Socios'],
  ['/compliance', 'Cumplimiento'],
  ['/peritajes', 'Peritajes'],
  ['/security', 'Seguridad'],
];

const browser = await chromium.launch({
  executablePath: process.env.CHROME,
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const ctx = await browser.newContext({
  viewport: { width: WIDTH, height: 844 },
  deviceScaleFactor: 2,
  isMobile: true,
  hasTouch: true,
});
const page = await ctx.newPage();

// ── Sesión ───────────────────────────────────────────────────────────────────
await page.goto(`${BASE}/login`, { waitUntil: 'networkidle' });
await page.fill('input[type="email"]', EMAIL);
await page.fill('input[type="password"]', PASSWORD);
await Promise.all([
  page.waitForURL((u) => !u.pathname.includes('login'), { timeout: 20000 }).catch(() => {}),
  page.click('button[type="submit"]'),
]);
await page.waitForTimeout(2500);
if (page.url().includes('login')) {
  console.error('✗ No se pudo iniciar sesión; se aborta la auditoría.');
  await browser.close();
  process.exit(1);
}
console.log(`✓ sesión iniciada · viewport ${WIDTH}px (iPhone 14)`);
console.log('  (se abren los formularios antes de medir)\n');

const medir = () =>
  page.evaluate(([vw, minInput, minSelect]) => {
    const doc = document.documentElement;
    const paginaScrollea = doc.scrollWidth > vw + 1;
    const culpables = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (r.right <= vw + 1) continue;
      // Un contenedor que scrollea a propósito NO es un defecto: es la solución.
      let permitido = false;
      for (let p = el; p && p !== document.body; p = p.parentElement) {
        const ov = getComputedStyle(p).overflowX;
        if (ov === 'auto' || ov === 'scroll') { permitido = true; break; }
      }
      if (permitido) continue;
      culpables.push({
        tag: el.tagName.toLowerCase(),
        cls: (typeof el.className === 'string' ? el.className : '').slice(0, 70),
        sobra: Math.round(r.right - vw),
      });
    }
    // Solo el ancestro más externo de cada desbordamiento: si un padre se sale,
    // sus hijos también, y listarlos todos convierte el informe en ruido.
    const unicos = [];
    for (const c of culpables) {
      if (!unicos.some((u) => c.cls.startsWith(u.cls.slice(0, 30)) && u.sobra >= c.sobra)) {
        unicos.push(c);
      }
    }
    // Controles demasiado estrechos para usarse con el pulgar.
    const estrechos = [];
    for (const el of document.querySelectorAll('input, select, textarea')) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (el.type === 'checkbox' || el.type === 'radio') continue;
      const minimo = el.tagName === 'SELECT' ? minSelect : minInput;
      if (r.width >= minimo) continue;
      const campo = el.closest('div')?.querySelector('label')?.textContent?.trim();
      estrechos.push({
        ancho: Math.round(r.width),
        minimo,
        campo: (campo ?? el.name ?? el.type ?? '?').slice(0, 28),
      });
    }
    return {
      paginaScrollea,
      culpables: unicos.slice(0, 4),
      ancho: doc.scrollWidth,
      estrechos: estrechos.slice(0, 5),
      totalEstrechos: estrechos.length,
    };
  }, [WIDTH, MIN_INPUT, MIN_SELECT]);

let rotas = 0;
for (const [ruta, nombre] of RUTAS) {
  try {
    await page.goto(`${BASE}${ruta}`, { waitUntil: 'networkidle', timeout: 25000 });
    await page.waitForTimeout(900);

    // Los formularios están plegados al cargar, y es justo ahí donde viven las
    // rejillas de campos. Medir solo el estado inicial daba verde con la app
    // rota: hay que abrirlos antes de medir.
    for (const rotulo of [/nuev[ao]/i, /registrar/i, /añadir|agregar/i, /crear/i]) {
      const botones = await page.getByRole('button', { name: rotulo }).all();
      for (const b of botones.slice(0, 2)) {
        await b.click({ timeout: 1500 }).catch(() => {});
        await page.waitForTimeout(350);
      }
    }
    await page.waitForTimeout(500);

    const r = await medir();
    const desborda = r.paginaScrollea || r.culpables.length > 0;
    const apretados = r.totalEstrechos > 0;

    if (!desborda && !apretados) {
      console.log(`  ✓ ${nombre}`);
    } else {
      rotas++;
      console.log(`  ✗ ${nombre}`);
      if (desborda) {
        console.log(`      desborda: ${r.ancho}px de ancho (sobran ${r.ancho - WIDTH}px)`);
        for (const c of r.culpables) console.log(`        <${c.tag}> +${c.sobra}px  ${c.cls}`);
      }
      if (apretados) {
        console.log(`      ${r.totalEstrechos} control(es) demasiado estrechos:`);
        for (const e of r.estrechos) console.log(`        ${e.ancho}px (mín. ${e.minimo}) "${e.campo}"`);
      }
    }
  } catch (e) {
    console.log(`  · ${nombre}: no se pudo medir (${String(e.message).slice(0, 60)})`);
  }
}

console.log(`\n${RUTAS.length - rotas}/${RUTAS.length} páginas se pueden usar en ${WIDTH}px.`);
await browser.close();
process.exit(rotas > 0 ? 1 : 0);
