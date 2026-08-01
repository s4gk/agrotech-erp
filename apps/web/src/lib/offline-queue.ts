import { get, set } from 'idb-keyval';
import { apiClient } from './api-client';

export const QUEUE_KEY = 'agrotech-sync-queue';
const MAX_RETRIES = 10;

export interface QueuedWrite {
  id: string;
  endpoint: string; // p.ej. '/weights'
  payload: unknown;
  label: string; // descripción legible para el usuario
  invalidate: string[]; // raíces de queryKey a invalidar tras sync
  createdAt: number;
  retries: number;
}

// crypto.randomUUID solo existe en contexto seguro (https/localhost); en
// producción servimos sobre http://<ip>, así que usamos un fallback robusto.
function genId(): string {
  try {
    if (window.isSecureContext && globalThis.crypto?.randomUUID) {
      return globalThis.crypto.randomUUID();
    }
  } catch {
    /* ignore */
  }
  return `q-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

type Listener = (count: number) => void;
const listeners = new Set<Listener>();

async function readQueue(): Promise<QueuedWrite[]> {
  return (await get<QueuedWrite[]>(QUEUE_KEY)) ?? [];
}

async function writeQueue(q: QueuedWrite[]): Promise<void> {
  await set(QUEUE_KEY, q);
  listeners.forEach((l) => l(q.length));
}

export async function enqueueWrite(
  item: Omit<QueuedWrite, 'id' | 'createdAt' | 'retries'>,
): Promise<void> {
  const q = await readQueue();
  q.push({ ...item, id: genId(), createdAt: Date.now(), retries: 0 });
  await writeQueue(q);
}

export async function getQueueSize(): Promise<number> {
  return (await readQueue()).length;
}

export function subscribeQueue(listener: Listener): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export interface FlushResult {
  synced: number;
  dropped: number;
  invalidate: string[];
}

let flushing = false;

// Envía la cola en orden FIFO. Reglas:
// - éxito: se elimina y se acumulan sus queryKeys a invalidar.
// - 4xx (payload inválido/duplicado): se descarta (nunca va a pasar) salvo 408/429.
// - red/5xx: se conserva para el próximo intento (incrementa retries; cap MAX_RETRIES).
export async function flushQueue(): Promise<FlushResult> {
  if (flushing || !navigator.onLine) return { synced: 0, dropped: 0, invalidate: [] };
  flushing = true;
  const invalidate = new Set<string>();
  let synced = 0;
  let dropped = 0;
  try {
    const q = await readQueue();
    const remaining: QueuedWrite[] = [];
    for (const item of q) {
      try {
        await apiClient.post(item.endpoint, item.payload);
        synced++;
        item.invalidate.forEach((k) => invalidate.add(k));
      } catch (err) {
        const status = (err as { response?: { status?: number } })?.response?.status;
        const isClientError = !!status && status >= 400 && status < 500 && status !== 408 && status !== 429;
        if (isClientError || item.retries + 1 >= MAX_RETRIES) {
          dropped++;
        } else {
          remaining.push({ ...item, retries: item.retries + 1 });
        }
      }
    }
    if (remaining.length !== q.length) await writeQueue(remaining);
  } finally {
    flushing = false;
  }
  return { synced, dropped, invalidate: [...invalidate] };
}

// POST con conciencia de conexión: si hay red envía al instante; si no, encola.
// Devuelve { queued: true } cuando se encoló para que la UI avise.
export async function offlineCapablePost<T>(
  endpoint: string,
  payload: unknown,
  meta: { label: string; invalidate: string[] },
): Promise<T | { queued: true }> {
  if (navigator.onLine) {
    const res = await apiClient.post<T>(endpoint, payload);
    return res.data;
  }
  await enqueueWrite({ endpoint, payload, label: meta.label, invalidate: meta.invalidate });
  return { queued: true };
}

export function isQueued(result: unknown): result is { queued: true } {
  return typeof result === 'object' && result !== null && (result as { queued?: boolean }).queued === true;
}
