/**
 * Elegir el servidor en tiempo de ejecución.
 *
 * Una sola app en las tiendas para todos los clientes, y cada cliente con su
 * propio servidor (single-tenant): la dirección no puede ir horneada en el
 * paquete. La app pregunta la primera vez —por código de finca, QR o la
 * dirección escrita— y la guarda en el teléfono.
 *
 * La web servida desde el propio servidor NO pregunta nada: usa la ruta
 * relativa `/api/v1`, como siempre.
 */

/** Dónde se guarda. La misma clave que ya usaba api-client (compatibilidad). */
export const CLAVE_SERVIDOR = 'agrotech.api-base';

/**
 * ¿Corre dentro de la envoltura nativa (Capacitor)? Ahí la app se sirve desde
 * el propio teléfono (`capacitor://localhost` en iOS, `https://localhost` en
 * Android) y una ruta relativa apuntaría a sí misma.
 */
export function esAppNativa(): boolean {
  const cap = (globalThis as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor;
  try {
    if (cap?.isNativePlatform?.()) return true;
  } catch {
    /* sin puente nativo */
  }
  return typeof location !== 'undefined' && location.protocol === 'capacitor:';
}

export function servidorGuardado(): string | null {
  try {
    const v = localStorage.getItem(CLAVE_SERVIDOR);
    return v && v.trim() ? v.trim() : null;
  } catch {
    return null;
  }
}

/** Dirección horneada al compilar, si la hay (APK de un cliente concreto). */
const HORNEADA: string | undefined = import.meta.env.VITE_API_BASE_URL;

/**
 * La app nativa sin servidor guardado ni horneado no sabe a quién hablarle:
 * hay que mostrarle la pantalla de elegir servidor antes que la de entrar.
 */
export function necesitaElegirServidor(): boolean {
  return esAppNativa() && servidaDesdeElTelefono() && !servidorGuardado() && !HORNEADA;
}

/**
 * ¿El código de la app vive en el teléfono? Es lo normal en la app instalada.
 * La excepción es el desarrollo con recarga en vivo (`server.url` apuntando al
 * túnel, ver scripts/ios-dev.sh): ahí la app viene del servidor de desarrollo,
 * la ruta relativa funciona por su proxy y no hay nada que preguntar.
 */
function servidaDesdeElTelefono(): boolean {
  if (typeof location === 'undefined') return true;
  return location.protocol === 'capacitor:' || location.hostname === 'localhost';
}

/**
 * Plantilla para convertir un código de finca en dirección, p. ej.
 * `https://{codigo}.agrotech.co/api/v1`. Se fija al compilar; sin plantilla el
 * código no se ofrece (todavía no hay dominio: ver PLAN_APP_MOVIL).
 */
const PLANTILLA: string | undefined = import.meta.env.VITE_SERVIDOR_PLANTILLA;

export function codigoDisponible(): boolean {
  return !!PLANTILLA && PLANTILLA.includes('{codigo}');
}

export type Interpretacion =
  | { ok: true; base: string; origen: 'url' | 'codigo' | 'qr' }
  | { ok: false; motivo: string };

/**
 * Convierte lo que escribió o escaneó el usuario en la base del API.
 *
 * Acepta:
 *  - una dirección: `https://finca.co`, `finca.co`, `http://10.0.0.5:3000`
 *    (sin ruta se le agrega `/api/v1`; con `/api/v1` se respeta);
 *  - el contenido del QR: la dirección tal cual o `agrotech://servidor?url=…`;
 *  - un código de finca (letras, números y guiones) si hay plantilla.
 */
export function interpretarServidor(entrada: string): Interpretacion {
  const t = entrada.trim();
  if (!t) return { ok: false, motivo: 'Escribe el código, la dirección o escanea el QR.' };

  let origen: 'url' | 'codigo' | 'qr' = 'url';
  let texto = t;
  const qr = /^agrotech:\/\/servidor\?(.+)$/i.exec(t);
  if (qr) {
    const url = new URLSearchParams(qr[1]).get('url');
    if (!url) return { ok: false, motivo: 'Ese QR no trae la dirección del servidor.' };
    texto = url;
    origen = 'qr';
  } else if (/^[a-z0-9][a-z0-9-]{1,40}$/i.test(t) && !t.includes('.')) {
    if (!codigoDisponible()) {
      return { ok: false, motivo: 'Para entrar con código falta configurar el dominio. Usa el QR o la dirección.' };
    }
    texto = PLANTILLA!.replace('{codigo}', t.toLowerCase());
    origen = 'codigo';
  }

  const conEsquema = /^https?:\/\//i.test(texto) ? texto : `https://${texto}`;
  let u: URL;
  try {
    u = new URL(conEsquema);
  } catch {
    return { ok: false, motivo: 'Esa dirección no es válida.' };
  }
  if (!u.hostname || u.hostname.includes(' ')) return { ok: false, motivo: 'Esa dirección no es válida.' };
  let ruta = u.pathname.replace(/\/+$/, '');
  if (!ruta) ruta = '/api/v1';
  return { ok: true, base: `${u.protocol}//${u.host}${ruta}`, origen };
}

export type Verificacion = { ok: true; aviso?: string } | { ok: false; motivo: string };

/**
 * Antes de guardar se pregunta al servidor si es de AgriTech. Cualquier
 * respuesta del API de Nest (incluso un 404 de un servidor anterior a
 * /servidor) cuenta; lo que no contesta, o contesta otra cosa, no se guarda.
 */
export async function verificarServidor(base: string, timeoutMs = 8000): Promise<Verificacion> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/servidor`, { signal: ctrl.signal, cache: 'no-store', credentials: 'omit' });
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const data = json && typeof json === 'object' ? (json.data as Record<string, unknown> | undefined) : undefined;
    if (res.ok && data?.app === 'agrotech-erp') return { ok: true };
    if (json && typeof json.statusCode === 'number') {
      return { ok: true, aviso: 'El servidor responde pero es de una versión anterior.' };
    }
    return { ok: false, motivo: 'Esa dirección responde, pero no es un servidor de AgriTech.' };
  } catch (e) {
    if ((e as { name?: string })?.name === 'AbortError') {
      return { ok: false, motivo: 'El servidor no contestó. Revisa la señal o la dirección.' };
    }
    // Sin respuesta legible: o no existe, o no deja entrar a la app (CORS).
    return {
      ok: false,
      motivo: 'No se pudo hablar con ese servidor. Revisa la dirección; si es correcta, el servidor debe permitir la app.',
    };
  } finally {
    clearTimeout(t);
  }
}

/** Guarda (o borra, con null) y recarga: el estado del servidor anterior no se arrastra. */
export function guardarServidor(base: string | null): void {
  try {
    if (base && base.trim()) localStorage.setItem(CLAVE_SERVIDOR, base.trim().replace(/\/+$/, ''));
    else localStorage.removeItem(CLAVE_SERVIDOR);
  } catch {
    /* sin almacenamiento no hay nada que guardar */
  }
  window.location.replace('/');
}

// ─── QR para instalar la app (pantalla Ajustes → App del celular) ───────────

/**
 * Base absoluta del API de ESTE servidor, para dársela a la app instalada.
 * En la web la base es relativa (`/api/v1`): se completa con el origen desde
 * el que se abrió la página, que es justo la dirección del servidor.
 */
export function direccionDeEsteServidor(apiBase: string, origen: string): string {
  const abs = /^https?:\/\//i.test(apiBase) ? apiBase : `${origen.replace(/\/+$/, '')}${apiBase}`;
  return abs.replace(/\/+$/, '');
}

/**
 * Lo que va dentro del QR. Es el formato que /servidor ya sabe leer
 * (interpretarServidor): `agrotech://servidor?url=…`. Con el esquema propio la
 * cámara del teléfono no lo abre como una página web cualquiera.
 */
export function contenidoQrServidor(base: string): string {
  return `agrotech://servidor?url=${encodeURIComponent(base)}`;
}

/** Problemas de la dirección que hay que decirle al dueño antes de imprimir el QR. */
export function avisosDireccion(base: string): string[] {
  const avisos: string[] = [];
  let u: URL;
  try {
    u = new URL(base);
  } catch {
    return ['La dirección no es válida.'];
  }
  if (u.protocol === 'http:') {
    avisos.push('Es http, sin candado: el iPhone no se conecta a direcciones sin HTTPS. Android sí, con aviso.');
  }
  const h = u.hostname;
  if (h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '[::1]') {
    avisos.push('Es «localhost»: esa dirección solo existe en este computador; el celular no la encuentra.');
  } else if (/^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h)) {
    avisos.push('Es una dirección de la red local: solo funciona con el celular conectado al Wi-Fi de la finca.');
  }
  return avisos;
}
