import axios from 'axios';
import { useAuthStore } from '@/store/auth.store';

/**
 * Base del API.
 *
 * En la web es RELATIVA a propósito: el mismo origen sirve la app y hace de
 * proxy al API, así no hay CORS ni configuración por entorno.
 *
 * Dentro de una envoltura nativa eso NO funciona: la app se sirve desde un
 * origen local del dispositivo, y una ruta relativa apuntaría a sí misma.
 *
 * ── Por qué es configurable en caliente y no solo al compilar ────────────────
 * Hornear la dirección en el APK obliga a recompilar y reinstalar cada vez que
 * el servidor cambia de sitio. Y cambia: hoy es una IP con puerto alto que las
 * redes móviles bloquean, mañana será el dominio con HTTPS, y en el campo puede
 * ser la dirección local de la finca. Que se pueda escribir desde la propia
 * app convierte un problema de compilación en un ajuste de treinta segundos.
 */
const CLAVE_SERVIDOR = 'agrotech.api-base';

/** Dirección por defecto: la horneada al compilar, o la relativa de la web. */
const BASE_POR_DEFECTO = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

/** Dirección que el usuario haya fijado a mano en este dispositivo, si existe. */
function baseGuardada(): string | null {
  try {
    const v = localStorage.getItem(CLAVE_SERVIDOR);
    return v && v.trim() ? v.trim() : null;
  } catch {
    // Modo privado o almacenamiento bloqueado: se sigue con la de por defecto.
    return null;
  }
}

export const API_BASE = baseGuardada() ?? BASE_POR_DEFECTO;

/** ¿La app está usando una dirección distinta a la de fábrica? */
export function servidorPersonalizado(): boolean {
  return baseGuardada() !== null;
}

/**
 * Cambia el servidor y recarga la app.
 *
 * Se recarga a propósito: hay estado (sesión, cachés de consultas) atado al
 * servidor anterior, y arrastrarlo a otro es pedir incoherencias difíciles de
 * rastrear. Empezar limpio es más barato que depurar eso.
 */
export function fijarServidor(base: string | null): void {
  try {
    if (base && base.trim()) {
      localStorage.setItem(CLAVE_SERVIDOR, base.trim().replace(/\/+$/, ''));
    } else {
      localStorage.removeItem(CLAVE_SERVIDOR);
    }
  } catch {
    /* sin almacenamiento no hay nada que guardar */
  }
  window.location.reload();
}

export const apiClient = axios.create({
  baseURL: API_BASE,
  withCredentials: true,
  headers: { 'Content-Type': 'application/json' },
});

// Inyectar access token en cada request desde el store (en memoria, no localStorage)
apiClient.interceptors.request.use((config) => {
  const token = useAuthStore.getState().accessToken;
  if (token) config.headers.Authorization = `Bearer ${token}`;
  return config;
});

let isRefreshing = false;
// Cada entrada permite resolver (con el nuevo token) o rechazar la petición encolada.
interface QueueEntry {
  resolve: (token: string) => void;
  reject: (reason: unknown) => void;
}
let refreshQueue: QueueEntry[] = [];

// Rutas de auth: un 401 aquí NO debe disparar refresh (sería un bucle/reload duro
// en, p.ej., un login con contraseña errada). Se propaga el error tal cual.
const AUTH_PATHS = ['/auth/login', '/auth/refresh', '/auth/register'];

// Interceptor de respuesta: si 401, renovar token y reintentar
apiClient.interceptors.response.use(
  (response) => response,
  async (error) => {
    const original = error.config;
    const url: string = original?.url ?? '';

    // No intentar refrescar en endpoints de autenticación
    if (AUTH_PATHS.some((p) => url.includes(p))) {
      return Promise.reject(error);
    }

    if (error.response?.status !== 401 || original._retry) {
      return Promise.reject(error);
    }

    original._retry = true;

    if (isRefreshing) {
      return new Promise((resolve, reject) => {
        refreshQueue.push({
          resolve: (token) => {
            original.headers.Authorization = `Bearer ${token}`;
            resolve(apiClient(original));
          },
          reject,
        });
      });
    }

    isRefreshing = true;

    try {
      const { data } = await axios.post<{ data: { accessToken: string } }>(
        `${API_BASE}/auth/refresh`,
        {},
        { withCredentials: true },
      );

      const newToken = data.data.accessToken;
      useAuthStore.getState().setAccessToken(newToken);
      refreshQueue.forEach((cb) => cb.resolve(newToken));
      refreshQueue = [];

      original.headers.Authorization = `Bearer ${newToken}`;
      return apiClient(original);
    } catch (refreshError) {
      // El refresh falló: rechazar todas las peticiones encoladas para que no
      // queden colgadas para siempre.
      refreshQueue.forEach((cb) => cb.reject(refreshError));
      refreshQueue = [];

      // Sin respuesta = se cayó la señal a mitad, NO venció la sesión. Antes
      // esto también cerraba la sesión: en el potrero, con una raya de señal,
      // el ganadero acababa en la pantalla de entrar sin haber hecho nada. Se
      // devuelve el error de red, que la cola trata como "reintenta luego".
      if (!(refreshError as { response?: unknown })?.response) {
        return Promise.reject(refreshError);
      }

      useAuthStore.getState().clearAuth();
      // La cola offline vacía en segundo plano: no se recarga la página en su
      // cara (cortaría la pasada a mitad). Basta con limpiar la sesión: las
      // rutas protegidas ya mandan a entrar, y la cola queda en pausa.
      if (!original._desdeCola && !window.location.pathname.startsWith('/login')) {
        window.location.href = '/login';
      }
      return Promise.reject(error);
    } finally {
      isRefreshing = false;
    }
  },
);
