import { API_BASE } from './api-client';

// ¿Hay conexión con el servidor?
//
// `navigator.onLine` solo dice si el equipo tiene alguna interfaz de red, y
// miente en los dos sentidos: hay Windows con adaptadores virtuales (VPN,
// Hyper-V) y navegadores con la pestaña "Offline" de DevTools olvidada que lo
// dejan en false con internet perfecto. Antes la app le creía a ciegas: salía
// el aviso "Sin conexión" con la app funcionando, y peor, cada guardado se iba
// a la cola offline en vez de al servidor — y la cola tampoco se vaciaba,
// porque preguntaba lo mismo.
//
// Ahora un "offline" del navegador se comprueba: se toca el servidor y, si
// contesta lo que sea (hasta un 404), hay conexión. Mientras siga sin contestar
// se reintenta cada PROBE_INTERVAL_MS.

const PROBE_INTERVAL_MS = 15_000;
const PROBE_TIMEOUT_MS = 5_000;

let online = typeof navigator === 'undefined' ? true : navigator.onLine;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function setOnline(value: boolean) {
  if (value === online) return;
  online = value;
  listeners.forEach((l) => l());
}

async function reachesServer(): Promise<boolean> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), PROBE_TIMEOUT_MS);
  try {
    // no-cors: en el APK el servidor es de otro origen; basta con que responda.
    await fetch(`${API_BASE}/ping?t=${Date.now()}`, {
      method: 'GET',
      mode: 'no-cors',
      cache: 'no-store',
      credentials: 'omit',
      signal: ctrl.signal,
    });
    return true;
  } catch {
    return false;
  } finally {
    clearTimeout(t);
  }
}

async function probe() {
  if (timer) {
    clearTimeout(timer);
    timer = null;
  }
  const ok = await reachesServer();
  setOnline(ok);
  if (!ok) timer = setTimeout(probe, PROBE_INTERVAL_MS);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => void probe());
  window.addEventListener('offline', () => void probe());
  if (!online) void probe();
}

export function isOnline(): boolean {
  return online;
}

export function subscribeOnline(cb: () => void): () => void {
  listeners.add(cb);
  return () => listeners.delete(cb);
}

/**
 * Comprueba ya contra el servidor, sin esperar a un evento del navegador. Lo
 * usa la app nativa al volver a primer plano o cuando el sistema avisa que hay
 * red (lib/nativo): con la WebView congelada en segundo plano esos eventos se
 * pierden.
 */
export function comprobarConexion(): Promise<void> {
  return probe();
}
