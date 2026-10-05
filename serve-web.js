const http = require('http');
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const DIST = path.join(__dirname, 'apps/web/dist');
const API_HOST = '127.0.0.1';
const API_PORT = 3000;
const WEB_PORT = parseInt(process.env.WEB_PORT, 10) || 4173;
const BIND = process.env.WEB_HOST || '0.0.0.0';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.webmanifest': 'application/manifest+json',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.apk': 'application/vnd.android.package-archive',
};

const PROXY_TIMEOUT_MS = 30_000;

// Proto que anunciamos al backend vía X-Forwarded-Proto. Por defecto 'http'
// (servido actual sin TLS). Cuando haya TLS delante (Caddy/nginx terminando
// HTTPS y reenviando aquí), poner FORWARDED_PROTO=https para que el backend
// emita cookies Secure y construya URLs https correctamente.
const FORWARDED_PROTO = process.env.FORWARDED_PROTO || 'http';

// Content-Security-Policy para una SPA. El front carga la fuente "Plus Jakarta
// Sans" desde Google Fonts (CSS en fonts.googleapis.com, ficheros en
// fonts.gstatic.com), por eso se permiten esos orígenes en style/font-src.
// connect-src incluye ws/wss para HMR en dev y same-origin para la API.
const CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "object-src 'none'",
  // Teselas del mapa de la finca: satélite y rótulos de Esri (arcgisonline) y
  // relieve de AWS (elevation-tiles-prod). MapLibre las baja con fetch, por eso
  // van también en connect-src; sin ellas el mapa se pinta gris.
  "img-src 'self' data: blob: https://*.tile.openstreetmap.org https://server.arcgisonline.com",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "connect-src 'self' ws: wss: https://server.arcgisonline.com https://s3.amazonaws.com",
  "manifest-src 'self'",
  "worker-src 'self' blob:",
].join('; ');

function setSecurityHeaders(res, req) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Content-Security-Policy', CSP);

  // HSTS SOLO cuando la petición llegó de verdad por HTTPS.
  //
  // Antes se mandaba siempre, con el comentario de que en HTTP era inofensivo.
  // No lo es, por dos motivos:
  //
  //  1. Este servidor no tiene TLS. Un navegador que registre "usa siempre
  //     HTTPS para este host" no puede conectarse — y max-age es de UN AÑO.
  //     Sacar a la gente del sistema durante un año por una cabecera decorativa
  //     es un precio absurdo.
  //  2. Cuando se pasa por un túnel HTTPS, la cabecera SÍ se registra, y con
  //     `includeSubDomains` se aplica a todo el dominio del túnel — que es de
  //     un tercero. Envenenar el dominio de otro no es cosa nuestra.
  //
  // Detrás de un proxy TLS (Caddy, el túnel) llega `x-forwarded-proto: https`;
  // ahí sí corresponde anunciarlo.
  const proto = req.headers['x-forwarded-proto'];
  if (proto === 'https') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
}

function proxy(req, res) {
  // Sanear cabeceras X-Forwarded-* del cliente: no confiar en lo que envíe (evita
  // spoofing de IP/proto). Las fijamos nosotros como edge real.
  const headers = { ...req.headers, host: `${API_HOST}:${API_PORT}` };
  for (const h of Object.keys(headers)) {
    if (/^x-forwarded-/i.test(h) || h.toLowerCase() === 'forwarded') delete headers[h];
  }
  const clientIp = (req.socket.remoteAddress || '').replace(/^::ffff:/, '');
  headers['x-forwarded-for'] = clientIp;
  headers['x-forwarded-proto'] = FORWARDED_PROTO;
  headers['x-forwarded-host'] = req.headers.host || '';

  const opts = { host: API_HOST, port: API_PORT, path: req.url, method: req.method, headers };

  const proxyReq = http.request(opts, (proxyRes) => {
    res.writeHead(proxyRes.statusCode, proxyRes.headers);
    proxyRes.pipe(res);
  });

  // Timeout: un backend colgado no debe agotar sockets indefinidamente.
  proxyReq.setTimeout(PROXY_TIMEOUT_MS, () => proxyReq.destroy(new Error('upstream timeout')));

  proxyReq.on('error', (err) => {
    console.error(`[web] proxy error ${req.method} ${req.url}: ${err.message}`);
    if (!res.headersSent) {
      res.writeHead(502, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ message: 'Bad gateway' }));
    } else {
      res.destroy();
    }
  });
  req.pipe(proxyReq);
}

function serveStatic(req, res) {
  const reqUrl = new URL(req.url, `http://localhost`);
  let pathname = decodeURIComponent(reqUrl.pathname);
  if (pathname.endsWith('/')) pathname += 'index.html';
  let filepath = path.join(DIST, pathname);

  if (!filepath.startsWith(DIST)) {
    setSecurityHeaders(res, req);
    res.writeHead(403);
    return res.end('Forbidden');
  }

  setSecurityHeaders(res, req);

  fs.stat(filepath, (err, stat) => {
    if (err || !stat.isFile()) {
      filepath = path.join(DIST, 'index.html');
    }
    const base = path.basename(filepath);
    const rel = path.relative(DIST, filepath);
    if (base === 'index.html' || base === 'sw.js' || base === 'registerSW.js' || base.endsWith('.webmanifest')) {
      // El navegador debe revalidar siempre: detecta nuevas versiones del SW y nuevos hashes de assets
      res.setHeader('Cache-Control', 'no-cache');
    } else if (rel.startsWith('assets' + path.sep)) {
      // Bundles fingerprinted por Vite: inmutables
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    } else {
      res.setHeader('Cache-Control', 'public, max-age=3600');
    }
    res.setHeader('Content-Type', MIME[path.extname(filepath)] || 'application/octet-stream');
    fs.createReadStream(filepath)
      .on('error', () => { res.writeHead(404); res.end('Not found'); })
      .pipe(res);
  });
}

/**
 * Descarga del instalable de Android.
 *
 * Vive fuera de `dist/` a propósito: esa carpeta se borra y se regenera en cada
 * compilación de la web, así que el APK desaparecería en el siguiente deploy.
 * Se sirve el más reciente de `dist-movil/`, con el tipo MIME que hace que
 * Android ofrezca instalarlo en vez de guardarlo como un archivo cualquiera.
 */
function serveApk(req, res) {
  const dir = path.join(__dirname, 'dist-movil');
  let apks = [];
  try {
    apks = fs.readdirSync(dir).filter((f) => f.endsWith('.apk'));
  } catch {
    /* la carpeta puede no existir todavía */
  }
  if (apks.length === 0) {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('Todavía no hay un APK publicado.');
  }
  // El más reciente por fecha de modificación.
  const elegido = apks
    .map((f) => ({ f, t: fs.statSync(path.join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t)[0].f;
  const ruta = path.join(dir, elegido);

  res.setHeader('Content-Type', MIME['.apk']);
  res.setHeader('Content-Disposition', `attachment; filename="${elegido}"`);
  res.setHeader('Content-Length', fs.statSync(ruta).size);
  // Sin caché: al publicar una versión nueva no debe servirse la vieja.
  res.setHeader('Cache-Control', 'no-store');
  fs.createReadStream(ruta)
    .on('error', () => { res.writeHead(404); res.end('No se pudo leer el APK'); })
    .pipe(res);
}

/**
 * Video de presentación del sistema, para mandar el enlace a un cliente.
 *
 * Como el APK, vive fuera de `dist/` (en `media/`) para que un deploy no lo
 * borre. `/video` es una página con el reproductor; el .mp4 se sirve con
 * soporte de rangos porque Safari en iPhone no reproduce un video sin ellos.
 */
const MEDIA = path.join(__dirname, 'media');
const VIDEO = 'AgriTech_ERP_demo.mp4';

function serveVideoPage(req, res, base = '/video') {
  setSecurityHeaders(res, req);
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.end(`<!doctype html><html lang="es"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>AgriTech ERP — video de presentación</title>
<style>
  body{margin:0;min-height:100vh;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:18px;
    background:#0b1f14;color:#d1fae5;font:16px/1.4 system-ui,-apple-system,"Segoe UI",sans-serif;padding:16px;box-sizing:border-box}
  h1{margin:0;color:#fff;font-size:22px;font-weight:700;text-align:center}
  video{width:100%;max-width:1200px;border-radius:12px;background:#000;box-shadow:0 20px 60px rgba(0,0,0,.5)}
  a{color:#4ade80}
</style></head><body>
<h1>AgriTech ERP · Gestión ganadera</h1>
<video src="${base}/${VIDEO}" controls playsinline preload="metadata"></video>
<p><a href="${base}/${VIDEO}">Abrir el video solo</a></p>
</body></html>`);
}

function serveVideo(req, res) {
  const ruta = path.join(MEDIA, VIDEO);
  let size;
  try {
    size = fs.statSync(ruta).size;
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    return res.end('El video no está publicado.');
  }
  setSecurityHeaders(res, req);
  res.setHeader('Content-Type', 'video/mp4');
  res.setHeader('Accept-Ranges', 'bytes');
  res.setHeader('Cache-Control', 'public, max-age=3600');

  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  if (m && (m[1] || m[2])) {
    let start = m[1] ? parseInt(m[1], 10) : size - parseInt(m[2], 10);
    let end = m[1] && m[2] ? parseInt(m[2], 10) : size - 1;
    start = Math.max(0, start);
    end = Math.min(end, size - 1);
    if (start > end) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    res.writeHead(206, { 'Content-Range': `bytes ${start}-${end}/${size}`, 'Content-Length': end - start + 1 });
    return fs.createReadStream(ruta, { start, end }).pipe(res);
  }
  res.writeHead(200, { 'Content-Length': size });
  fs.createReadStream(ruta).pipe(res);
}

http.createServer((req, res) => {
  // El video también cuelga de /api/video: el service worker de la PWA solo deja
  // pasar /api al servidor, y a quien ya usó la app `/video` le abre la app.
  if (req.url === '/api/video' || req.url === '/api/video/') return serveVideoPage(req, res, '/api/video');
  if (req.url === `/api/video/${VIDEO}`) return serveVideo(req, res);
  if (req.url.startsWith('/api') || req.url.startsWith('/uploads')) return proxy(req, res);
  if (req.url === '/app.apk' || req.url === '/descargar') return serveApk(req, res);
  if (req.url === '/video' || req.url === '/video/') return serveVideoPage(req, res);
  if (req.url === `/video/${VIDEO}`) return serveVideo(req, res);
  return serveStatic(req, res);
}).listen(WEB_PORT, BIND, () => {
  console.log(`[web] serving ${DIST} on http://${BIND}:${WEB_PORT}`);
  console.log(`[web] proxying /api, /uploads -> http://${API_HOST}:${API_PORT}`);
});
