import { useNavigate } from 'react-router-dom';
import { useQueryClient } from '@tanstack/react-query';
import { del } from 'idb-keyval';
import { useAuthStore } from '@/store/auth.store';
import { PERSIST_CACHE_KEY } from '@/lib/query-persister';
import { QUEUE_KEY } from '@/lib/offline-queue';
import { apiClient } from '@/lib/api-client';

export function useLogout() {
  const clearAuth = useAuthStore((s) => s.clearAuth);
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  return async function logout() {
    try { await apiClient.post('/auth/logout'); } finally {
      clearAuth();
      // Limpiar el cache en memoria de react-query (evita fuga de datos entre
      // usuarios en el mismo dispositivo).
      try {
        queryClient.clear();
      } catch {
        /* noop */
      }
      // Borrar el cache persistido en IndexedDB y la cola offline.
      try {
        await del(PERSIST_CACHE_KEY);
        await del(QUEUE_KEY);
      } catch {
        /* noop */
      }
      navigate('/login');
    }
  };
}
