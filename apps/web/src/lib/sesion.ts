/**
 * Transporte del refresh token: cookie en la web, almacenamiento seguro en la
 * app nativa.
 *
 * ── Por qué la app nativa no usa la cookie ───────────────────────────────────
 * Dentro de Capacitor la app vive en `capacitor://localhost` (iOS) o
 * `https://localhost` (Android) y el API en el servidor del cliente: la cookie
 * httpOnly del refresh es de OTRO origen. WKWebView la trata como cookie de
 * terceros y con ITP la descarta cuando quiere; el resultado es una sesión que
 * "se cae sola" a los días, justo en el potrero.
 *
 * Así que en nativo el login pide el refresh en el cuerpo (`client: 'native'`)
 * y se guarda en el Keychain (iOS) / Keystore (Android) con
 * `@aparajita/capacitor-secure-storage`. `@capacitor/preferences` NO sirve:
 * guarda en texto plano (UserDefaults / SharedPreferences). La rotación con jti
 * y la revalidación de membresía del API son las mismas: solo cambia por dónde
 * viaja el token.
 *
 * La web no cambia: cookie httpOnly, nunca legible por JS.
 */
import axios from 'axios';
import { SecureStorage, KeychainAccess } from '@aparajita/capacitor-secure-storage';
import { esAppNativa } from './servidor';

/** Clave en el almacén seguro. Guarda `{ servidor, token }` (ver abajo). */
export const CLAVE_REFRESH = 'agrotech.refresh';

interface Guardado {
  /** Base del API que emitió el token. Un token de otro servidor no sirve. */
  servidor: string;
  token: string;
}

/** ¿El refresh viaja en el cuerpo (app nativa) en vez de en la cookie (web)? */
export function refreshEnCuerpo(): boolean {
  return esAppNativa();
}

/** Lo que se añade al cuerpo del login: el opt-in explícito de la app nativa. */
export function extraLogin(): { client?: 'native' } {
  return refreshEnCuerpo() ? { client: 'native' } : {};
}

export async function leerRefresh(servidor: string): Promise<string | null> {
  if (!refreshEnCuerpo()) return null;
  try {
    const crudo = await SecureStorage.getItem(CLAVE_REFRESH);
    if (!crudo) return null;
    const g = JSON.parse(crudo) as Partial<Guardado>;
    // Se cambió de servidor (pantalla /servidor): el token viejo no vale aquí.
    return g.servidor === servidor && typeof g.token === 'string' ? g.token : null;
  } catch {
    return null;
  }
}

export async function guardarRefresh(servidor: string, token: string): Promise<void> {
  if (!refreshEnCuerpo()) return;
  const valor: Guardado = { servidor, token };
  await SecureStorage.set(
    CLAVE_REFRESH,
    JSON.stringify(valor),
    false,
    // Nunca a iCloud: es una sesión de ESTE teléfono.
    false,
    // Legible con la pantalla bloqueada tras el primer desbloqueo (la cola puede
    // sincronizar en segundo plano) y sin migrar a otro aparato en un respaldo.
    KeychainAccess.afterFirstUnlockThisDeviceOnly,
  );
}

export async function borrarRefresh(): Promise<void> {
  if (!refreshEnCuerpo()) return;
  try {
    await SecureStorage.remove(CLAVE_REFRESH);
  } catch {
    /* no había nada */
  }
}

/**
 * Error con forma de respuesta 401: los que llaman distinguen "sin señal" (sin
 * `response`) de "la sesión no sirve" (con `response`). No tener token guardado
 * es lo segundo.
 */
function sinSesion(): Error & { response: { status: number } } {
  return Object.assign(new Error('Sin sesión guardada en el dispositivo'), { response: { status: 401 } });
}

let enCurso: Promise<string> | null = null;

/**
 * Renueva el access token y devuelve el nuevo.
 *
 * UNA sola renovación a la vez. Con rotación, dos refresh simultáneos con el
 * mismo token hacen que el segundo choque con "already used" y cierre la sesión
 * (pasa al abrir la app: el arranque y el primer 401 de la cola a la vez). Con
 * la cookie el navegador ya serializaba un poco; con el token en el cuerpo no.
 */
export function renovarAccessToken(base: string): Promise<string> {
  if (enCurso) return enCurso;
  enCurso = (async () => {
    if (!refreshEnCuerpo()) {
      const { data } = await axios.post<{ data: { accessToken: string } }>(
        `${base}/auth/refresh`,
        {},
        { withCredentials: true },
      );
      return data.data.accessToken;
    }

    const token = await leerRefresh(base);
    if (!token) throw sinSesion();
    try {
      const { data } = await axios.post<{ data: { accessToken: string; refreshToken?: string } }>(
        `${base}/auth/refresh`,
        { refreshToken: token },
      );
      // El viejo quedó revocado en el servidor: guardar el nuevo YA, antes de
      // devolver nada, o el siguiente arranque mandaría uno muerto.
      if (data.data.refreshToken) await guardarRefresh(base, data.data.refreshToken);
      return data.data.accessToken;
    } catch (err) {
      // El servidor dijo que no (vencido, revocado, ya usado): borrarlo. Sin
      // respuesta (sin señal) se conserva: la sesión puede seguir viva.
      const status = (err as { response?: { status?: number } })?.response?.status;
      if (status === 401 || status === 403) await borrarRefresh();
      throw err;
    }
  })().finally(() => {
    enCurso = null;
  });
  return enCurso;
}

/**
 * Revoca la sesión en el servidor y la olvida en el teléfono. En la web el
 * servidor la toma de la cookie. Lanza si no hubo respuesta; el token local se
 * borra igual (cerrar sesión es cerrar sesión, con o sin señal).
 */
export async function cerrarSesionRemota(
  post: (url: string, body: unknown) => Promise<unknown>,
  base: string,
): Promise<void> {
  const token = await leerRefresh(base);
  try {
    await post('/auth/logout', token ? { refreshToken: token } : {});
  } finally {
    await borrarRefresh();
  }
}

/**
 * Login con el opt-in nativo, tolerante a un API anterior a esta rama.
 *
 * El API viejo valida con forbidNonWhitelisted y contesta 400 «property client
 * should not exist»: la app nativa no podría ni entrar contra un servidor sin
 * actualizar. En ese caso se reintenta sin el campo (sesión por cookie, la de
 * antes: entra, aunque en iOS la sesión no sobreviva a cerrar la app).
 */
export async function loginNativoTolerante<T>(
  post: (url: string, body: unknown) => Promise<T>,
  datos: Record<string, unknown>,
): Promise<T> {
  const extra = extraLogin();
  try {
    return await post('/auth/login', { ...datos, ...extra });
  } catch (err) {
    if (extra.client && apiSinLoginNativo(err)) return post('/auth/login', datos);
    throw err;
  }
}

function apiSinLoginNativo(err: unknown): boolean {
  const e = err as { response?: { status?: number; data?: { message?: unknown } } };
  if (e?.response?.status !== 400) return false;
  const m = e.response.data?.message;
  const texto = Array.isArray(m) ? m.join(' ') : String(m ?? '');
  return /property client should not exist/.test(texto);
}

/** Solo para tests: olvidar una renovación en curso. */
export function _reiniciarParaTests(): void {
  enCurso = null;
}
