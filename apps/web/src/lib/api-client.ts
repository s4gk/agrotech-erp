import axios from 'axios';
import { useAuthStore } from '@/store/auth.store';

/**
 * Base del API.
 *
 * En la web es RELATIVA a propósito: el mismo origen sirve la app y hace de
 * proxy al API, así no hay CORS ni configuración por entorno.
 *
 * Dentro de una envoltura nativa (Capacitor) eso NO funciona: la app se sirve
 * desde `capacitor://localhost`, y una ruta relativa apuntaría a sí misma en
 * vez de al servidor. Por eso se permite fijarla con `VITE_API_BASE_URL` al
 * compilar el paquete nativo.
 */
export const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1';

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
      // queden colgadas para siempre, limpiar sesión y volver a login.
      refreshQueue.forEach((cb) => cb.reject(refreshError));
      refreshQueue = [];
      useAuthStore.getState().clearAuth();
      window.location.href = '/login';
      return Promise.reject(error);
    } finally {
      isRefreshing = false;
    }
  },
);
