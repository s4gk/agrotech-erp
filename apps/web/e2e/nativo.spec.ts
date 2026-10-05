import { test, expect, type Page } from '@playwright/test';
import jsQR from 'jsqr';

/**
 * Lo de la rama app/nativo que se ve en el navegador:
 *  - la web NO cambió su sesión: login sin `client`, refresh con cuerpo vacío
 *    (va por cookie); el refresh token nunca aparece en una respuesta;
 *  - «App del celular» muestra un QR que, sacado de una captura de pantalla
 *    (como la foto que toma el teléfono), se lee con el mismo jsQR de /servidor.
 *
 * Solo lee del API (cuenta demo); no escribe nada.
 *
 *   E2E_BASE_URL=http://127.0.0.1:5194 pnpm --filter web e2e e2e/nativo.spec.ts
 */

const DEMO = {
  email: process.env.E2E_DEMO_EMAIL ?? 'demo@agrotech.co',
  password: process.env.E2E_DEMO_PASSWORD ?? 'Demo2026!',
};

async function entrar(page: Page) {
  await page.goto('/login');
  await page.getByPlaceholder('juan@finca.co').fill(DEMO.email);
  await page.getByPlaceholder('••••••••').fill(DEMO.password);
  await page.getByRole('button', { name: 'Iniciar sesión' }).click();
  await page.waitForURL('**/dashboard', { timeout: 30_000 });
}

test('web: la sesión sigue por cookie (sin client=native ni token en el cuerpo)', async ({ page }) => {
  const cuerposRefresh: string[] = [];
  page.on('request', (r) => {
    if (r.url().includes('/auth/refresh')) cuerposRefresh.push(r.postData() ?? '');
  });

  const [login] = await Promise.all([
    page.waitForRequest((r) => r.url().includes('/auth/login')),
    entrar(page),
  ]);
  const enviado = JSON.parse(login.postData() ?? '{}');
  expect(enviado).not.toHaveProperty('client');
  const resp = await login.response();
  const json = (await resp!.json()) as { data: Record<string, unknown> };
  expect(json.data).toHaveProperty('accessToken');
  expect(json.data).not.toHaveProperty('refreshToken');

  // El arranque pidió refresh antes de entrar: por cookie, con cuerpo vacío.
  expect(cuerposRefresh.length).toBeGreaterThan(0);
  for (const c of cuerposRefresh) expect(JSON.parse(c || '{}')).toEqual({});
});

for (const vista of [
  { nombre: 'escritorio', viewport: { width: 1280, height: 900 } },
  { nombre: 'celular', viewport: { width: 390, height: 844 } },
]) {
  test(`QR del servidor legible (${vista.nombre})`, async ({ page }) => {
    await page.setViewportSize(vista.viewport);
    await entrar(page);
    await page.evaluate(() => {
      history.pushState({}, '', '/servidor-qr');
      dispatchEvent(new PopStateEvent('popstate'));
    });

    const qr = page.getByTestId('qr-servidor');
    await expect(qr).toBeVisible({ timeout: 20_000 });
    const base = await page.getByTestId('direccion-servidor').innerText();
    expect(base).toBe(`${new URL(page.url()).origin}/api/v1`);

    // La captura (lo que vería la cámara) se decodifica a píxeles en el propio
    // navegador con un canvas y se lee con jsQR aquí, como hace /servidor.
    const b64 = (await qr.screenshot()).toString('base64');
    const img = await page.evaluate(async (src) => {
      const im = new Image();
      im.src = `data:image/png;base64,${src}`;
      await im.decode();
      const c = document.createElement('canvas');
      c.width = im.width;
      c.height = im.height;
      const ctx = c.getContext('2d')!;
      ctx.drawImage(im, 0, 0);
      return { w: im.width, h: im.height, px: Array.from(ctx.getImageData(0, 0, im.width, im.height).data) };
    }, b64);
    const leido = jsQR(new Uint8ClampedArray(img.px), img.w, img.h)?.data;
    expect(leido).toBe(`agrotech://servidor?url=${encodeURIComponent(base)}`);

    await page.screenshot({ path: `test-results/servidor-qr-${vista.nombre}.png`, fullPage: true });
  });
}
