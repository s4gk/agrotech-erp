// Pesaje en serie con el lector, sin señal: cada animal que pasa por la manga
// deja su pesaje en la cola, en orden y sin pisar al anterior, y al volver la
// señal suben todos con su clientRequestId.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';

const api = vi.hoisted(() => ({ post: vi.fn(), patch: vi.fn(), online: false }));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: api.post, patch: api.patch, get: vi.fn() } }));
vi.mock('@/lib/connectivity', () => ({ isOnline: () => api.online }));

import { useAuthStore } from '@/store/auth.store';
import { registrarPeso } from './useWeights';
import { detectorDeRafaga, INTERKEY_MS } from './useHidScanner';
import { flushQueue, readQueue } from '@/lib/offline-queue';

beforeEach(async () => {
  await clear();
  api.post.mockReset();
  api.online = false;
  useAuthStore.setState({
    user: { id: 'u-1', email: 'a@b.co', firstName: '', lastName: '' },
    currentOrganizationId: 'org-1',
    isAuthenticated: true,
  });
});

describe('pesaje en serie sin señal', () => {
  it('dos animales seguidos quedan en la cola, en orden, y suben con su id', async () => {
    // Sin esperar entre uno y otro: el vaquero no espera a que el teléfono
    // termine de guardar para leer la siguiente oreja.
    const [r1, r2] = await Promise.all([
      registrarPeso({ animalId: 'a1', weightKg: 321, weightDate: '2026-10-06' }),
      registrarPeso({ animalId: 'a2', weightKg: 298.5, weightDate: '2026-10-06' }),
    ]);
    expect(r1).toEqual({ queued: true });
    expect(r2).toEqual({ queued: true });
    expect(api.post).not.toHaveBeenCalled();

    const cola = await readQueue();
    expect(cola.map((w) => [w.endpoint, (w.payload as { animalId: string }).animalId])).toEqual([
      ['/weights', 'a1'],
      ['/weights', 'a2'],
    ]);
    expect(new Set(cola.map((w) => w.id)).size).toBe(2);

    api.online = true;
    api.post.mockResolvedValue({ data: { data: { gmd: null, previousWeight: null } } });
    const r = await flushQueue();
    expect(r.synced).toBe(2);
    expect(api.post.mock.calls.map((c) => c[1])).toEqual([
      expect.objectContaining({ animalId: 'a1', weightKg: 321, clientRequestId: cola[0]!.id }),
      expect.objectContaining({ animalId: 'a2', weightKg: 298.5, clientRequestId: cola[1]!.id }),
    ]);
    expect(await readQueue()).toHaveLength(0);
  });
});

describe('lector escribiendo dentro del campo de peso', () => {
  const teclear = (d: ReturnType<typeof detectorDeRafaga>, texto: string, t0: number, paso: number) => {
    let t = t0;
    for (const k of texto) d.tecla(k, (t += paso));
    return d.tecla('Enter', t + paso);
  };

  it('una ráfaga del lector es una chapeta, no un peso', () => {
    const d = detectorDeRafaga();
    expect(teclear(d, '170000000000001', 1000, 5)).toBe('170000000000001');
  });

  it('un peso tecleado a mano y Enter no es una lectura', () => {
    const d = detectorDeRafaga();
    expect(teclear(d, '321', 1000, INTERKEY_MS + 80)).toBeNull();
  });

  it('peso a mano y luego la ráfaga: solo cuenta la ráfaga', () => {
    const d = detectorDeRafaga();
    teclear(d, '32', 0, 200); // sin Enter: se queda escrito
    expect(teclear(d, '170000000000002', 5000, 5)).toBe('170000000000002');
  });
});
