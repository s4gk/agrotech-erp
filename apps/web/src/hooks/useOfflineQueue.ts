import { useEffect, useState } from 'react';
import { getQueueState, peekQueueState, subscribeQueue, type QueueState } from '@/lib/offline-queue';
import { useAuthStore } from '@/store/auth.store';

/** Estado de la cola (pendientes, fallidas, de otra cuenta, sesión caída). */
export function useQueueState(): QueueState {
  const [state, setState] = useState<QueueState>(peekQueueState);
  // La cuenta "mía" depende de quién está dentro: al entrar o salir se recalcula.
  const userId = useAuthStore((s) => s.user?.id);
  const orgId = useAuthStore((s) => s.currentOrganizationId);
  useEffect(() => {
    let active = true;
    getQueueState().then((s) => {
      if (active) setState(s);
    });
    const unsub = subscribeQueue((s) => setState(s));
    return () => {
      active = false;
      unsub();
    };
  }, [userId, orgId]);
  return state;
}

export function usePendingSyncCount(): number {
  return useQueueState().pending;
}
