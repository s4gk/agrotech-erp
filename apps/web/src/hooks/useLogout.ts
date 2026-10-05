import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { del } from 'idb-keyval';
import { useAuthStore } from '@/store/auth.store';
import { PERSIST_CACHE_KEY } from '@/lib/query-persister';
import { flushQueue, getQueueState } from '@/lib/offline-queue';
import { isOnline } from '@/lib/connectivity';
import { apiClient, API_BASE } from '@/lib/api-client';
import { cerrarSesionRemota } from '@/lib/sesion';
import { olvidarDispositivo } from '@/lib/push';
import { useConfirm } from '@/components/ui/confirm-dialog';

/**
 * Cierra sesión SIN tirar la cola offline.
 *
 * Antes se borraba la cola al salir, en silencio: un trabajador que apuntaba
 * pesajes toda la mañana sin señal y luego "cerraba sesión para dejarle el
 * teléfono al patrón" los perdía todos. Ahora:
 *  1. con señal, primero se intenta subir lo pendiente;
 *  2. si aún queda algo, se avisa con el número y se pregunta;
 *  3. lo que queda se CONSERVA en el teléfono, marcado con su cuenta: sube
 *     cuando esa misma cuenta vuelva a entrar, y nunca con otra.
 *     Borrarlo es una decisión explícita en la pantalla de Pendientes.
 *
 * La caché de consultas sí se borra (datos de la finca a la vista de quien
 * entre después); la cola no expone datos: solo lo que esa cuenta apuntó.
 *
 * Devuelve false si el usuario se arrepintió.
 */
export function useLogout() {
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const confirm = useConfirm();

  return async function logout(): Promise<boolean> {
    let estado = await getQueueState();
    if (estado.pending > 0 && isOnline() && !estado.authRequired) {
      try {
        await flushQueue();
      } catch {
        /* se avisa abajo con lo que quede */
      }
      estado = await getQueueState();
    }
    const quedan = estado.pending + estado.failed;
    if (quedan > 0) {
      const ok = await confirm({
        title: `Hay ${quedan} ${quedan === 1 ? 'dato' : 'datos'} sin subir`,
        description:
          'Se quedan guardados en este teléfono y suben solos cuando vuelvas a entrar con esta misma cuenta. ' +
          'Si alguien entra con otra cuenta, no se mezclan con los suyos.',
        confirmLabel: 'Salir y conservarlos',
        cancelLabel: 'Quedarme',
      });
      if (!ok) return false;
    }

    // Antes del logout: borrar el token push necesita el access token aún vivo.
    await olvidarDispositivo();
    try {
      // En la app nativa manda (y borra) el token del almacén seguro.
      await cerrarSesionRemota((url, body) => apiClient.post(url, body), API_BASE);
    } catch {
      /* sin señal el servidor no se entera; la sesión local se cierra igual */
    } finally {
      clearAuth();
      // Limpiar el cache en memoria de react-query (evita fuga de datos entre
      // usuarios en el mismo dispositivo).
      try {
        queryClient.clear();
      } catch {
        /* noop */
      }
      // Borrar el cache persistido en IndexedDB. La cola NO (ver arriba).
      try {
        await del(PERSIST_CACHE_KEY);
      } catch {
        /* noop */
      }
      navigate('/login');
    }
    return true;
  };
}
