// Abrir el turno de ordeño SIN señal: antes era imposible (hacía falta el id
// del servidor para colgar los litros). Ahora el id lo pone el teléfono, la
// apertura sube primero y los litros detrás.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';
import { QueryClient } from '@tanstack/react-query';

const api = vi.hoisted(() => ({ post: vi.fn(), patch: vi.fn(), online: false }));
vi.mock('@/lib/api-client', () => ({ apiClient: { post: api.post, patch: api.patch, get: vi.fn() } }));
vi.mock('@/lib/connectivity', () => ({ isOnline: () => api.online }));

import { useAuthStore } from '@/store/auth.store';
import { abrirTurno, type MilkingSession } from './useMilk';
import { crearAnimal } from './useAnimals';
import { flushQueue, offlineCapablePost, offlineCapablePatch, readQueue } from '@/lib/offline-queue';

beforeEach(async () => {
  await clear();
  api.post.mockReset();
  api.patch.mockReset();
  api.online = false;
  useAuthStore.setState({
    user: { id: 'u-1', email: 'a@b.co', firstName: '', lastName: '' },
    currentOrganizationId: 'org-1',
    isAuthenticated: true,
  });
});

describe('abrir turno sin señal', () => {
  it('abre el turno en el teléfono, lo deja visible y los litros suben después de la apertura', async () => {
    const qc = new QueryClient();
    const { id, queued } = await abrirTurno(qc, 'f1', { sessionDate: '2026-10-05', shift: 'AM' });

    expect(queued).toBe(true);
    // El turno aparece abierto en la caché: el registro rápido lo encuentra.
    const lista = qc.getQueryData<MilkingSession[]>(['milk', 'sessions', 'f1']);
    expect(lista?.[0]).toMatchObject({ id, status: 'OPEN', shift: 'AM' });

    await offlineCapablePatch(`/milk/sessions/${id}/records`, { records: [{ animalId: 'a1', liters: 11 }] }, {
      label: '11 L', invalidate: ['milk'], coalesceKey: `milk:${id}:a1`,
    });
    await offlineCapablePost(`/milk/sessions/${id}/close`, {}, { label: 'Cierre', invalidate: ['milk'] });

    const q = await readQueue();
    expect(q.map((w) => w.label)).toEqual([
      'Apertura del turno AM del 2026-10-05', '11 L', 'Cierre',
    ]);
    // El id del turno viaja en el cuerpo de la apertura: el API lo acepta.
    expect(q[0]?.payload).toMatchObject({ id, farmId: 'f1', shift: 'AM' });

    // Vuelve la señal: apertura, litros y cierre, en ese orden.
    api.online = true;
    api.post.mockImplementation(() => Promise.resolve({ data: { data: { id } } }));
    api.patch.mockImplementation(() => Promise.resolve({ data: { data: {} } }));
    const r = await flushQueue();
    expect(r.synced).toBe(3);
    expect(api.post.mock.calls.map((c) => c[0])).toEqual(['/milk/sessions', `/milk/sessions/${id}/close`]);
    expect(api.patch.mock.calls[0]?.[0]).toBe(`/milk/sessions/${id}/records`);
    // La apertura sale antes que los litros.
    expect(api.post.mock.invocationCallOrder[0]!).toBeLessThan(api.patch.mock.invocationCallOrder[0]!);
  });
});

describe('alta de animal sin señal', () => {
  it('el animal aparece en el hato del teléfono y su pesaje espera al alta', async () => {
    const qc = new QueryClient();
    qc.setQueryData(['animals', 'f1', { all: true }], []);
    const { animal, queued } = await crearAnimal(qc, 'f1', { sex: 'FEMALE', officialTag: 'CO-9' });
    expect(queued).toBe(true);
    expect(qc.getQueryData<{ id: string }[]>(['animals', 'f1', { all: true }])?.map((a) => a.id)).toEqual([
      animal.id,
    ]);

    // Con señal intermitente: vuelve, pero el pesaje no se adelanta al alta.
    api.online = true;
    const r = await offlineCapablePost('/weights', { animalId: animal.id, weightKg: 30 }, {
      label: 'Pesaje', invalidate: [],
    });
    expect(r).toEqual({ queued: true });
    expect(api.post).not.toHaveBeenCalled();
  });
});
