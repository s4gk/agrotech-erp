// Tests de la cola offline. Cada caso es un dato del campo que antes se podía
// perder o duplicar: el pesaje de una semana sin señal que se tiraba con el
// 401, el reintento que creaba el registro dos veces, el pesaje del ternero
// nuevo que llegaba antes que su alta.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { clear } from 'idb-keyval';

const api = vi.hoisted(() => ({
  post: vi.fn(),
  patch: vi.fn(),
  online: true,
}));

vi.mock('./api-client', () => ({ apiClient: { post: api.post, patch: api.patch } }));
vi.mock('./connectivity', () => ({ isOnline: () => api.online }));

import { useAuthStore } from '@/store/auth.store';
import {
  MAX_RETRIES,
  clearAuthRequired,
  describirCola,
  discardEntry,
  enqueueWrite,
  flushQueue,
  getQueueState,
  nuevoId,
  offlineCapablePatch,
  offlineCapablePost,
  readQueue,
  retryEntry,
} from './offline-queue';

const YO = { id: 'u-1', email: 'a@b.co', firstName: 'Ana', lastName: 'G' };
const ORG = 'org-1';

function entrar(userId = YO.id, org = ORG) {
  useAuthStore.setState({ user: { ...YO, id: userId }, currentOrganizationId: org, isAuthenticated: true });
}

/** Error con la forma de axios. */
function httpError(status: number, message = 'x', headers: Record<string, string> = {}) {
  return Object.assign(new Error(message), { response: { status, data: { message }, headers } });
}
const sinRed = () => Object.assign(new Error('Network Error'), { response: undefined });

const ok = (data: unknown = { id: 'srv' }) => Promise.resolve({ data: { data } });

beforeEach(async () => {
  await clear();
  api.post.mockReset();
  api.patch.mockReset();
  api.online = true;
  clearAuthRequired();
  entrar();
});

describe('nuevoId', () => {
  it('genera UUID v4 válidos (el API los valida con @IsUUID)', () => {
    const re = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
    for (let i = 0; i < 50; i++) expect(nuevoId()).toMatch(re);
  });
});

describe('401 al sincronizar', () => {
  it('NO descarta: pausa la cola, conserva todo y se reanuda al volver a entrar', async () => {
    await enqueueWrite({ endpoint: '/weights', payload: { kg: 300 }, label: 'Pesaje 300', invalidate: [] });
    await enqueueWrite({ endpoint: '/weights', payload: { kg: 310 }, label: 'Pesaje 310', invalidate: [] });
    api.post.mockRejectedValueOnce(httpError(401, 'Unauthorized'));

    const r = await flushQueue();

    expect(r.authRequired).toBe(true);
    expect(r.synced).toBe(0);
    // Tras el 401 no se intenta nada más: sería otro 401 por cada entrada.
    expect(api.post).toHaveBeenCalledTimes(1);
    const q = await readQueue();
    expect(q).toHaveLength(2);
    expect(q.every((w) => !w.failed)).toBe(true);
    expect((await getQueueState()).authRequired).toBe(true);

    // Vuelve a entrar: la cola sale entera.
    clearAuthRequired();
    api.post.mockImplementation(() => ok());
    const r2 = await flushQueue();
    expect(r2.synced).toBe(2);
    expect(await readQueue()).toHaveLength(0);
  });

  it('un 403 por sesión vencida también pausa; un 403 de permisos queda como fallido', async () => {
    await enqueueWrite({ endpoint: '/a', payload: {}, label: 'A', invalidate: [] });
    api.post.mockRejectedValueOnce(httpError(403, 'Sesión expirada'));
    expect((await flushQueue()).authRequired).toBe(true);
    clearAuthRequired();

    api.post.mockRejectedValueOnce(httpError(403, 'Insufficient permissions'));
    const r = await flushQueue();
    expect(r.authRequired).toBe(false);
    expect(r.failedLabels).toEqual(['A']);
    expect((await readQueue())[0]?.failed?.status).toBe(403);
  });
});

describe('errores del servidor', () => {
  it('un 4xx no se borra: queda como fallido con el motivo y lo demás sigue', async () => {
    await enqueueWrite({ endpoint: '/weights', payload: { kg: -1 }, label: 'Malo', invalidate: [] });
    await enqueueWrite({ endpoint: '/weights', payload: { kg: 300 }, label: 'Bueno', invalidate: ['weights'] });
    api.post.mockRejectedValueOnce(httpError(400, 'kg debe ser positivo')).mockImplementationOnce(() => ok());

    const r = await flushQueue();

    expect(r.synced).toBe(1);
    expect(r.failedLabels).toEqual(['Malo']);
    expect(r.invalidate).toEqual(['weights']);
    const q = await readQueue();
    expect(q).toHaveLength(1);
    expect(q[0]?.failed?.message).toBe('kg debe ser positivo');
    expect(await getQueueState()).toMatchObject({ pending: 0, failed: 1 });

    // Un fallido no se reenvía solo en cada pasada…
    api.post.mockClear();
    await flushQueue();
    expect(api.post).not.toHaveBeenCalled();
    // …pero sí cuando el usuario toca "Reintentar".
    await retryEntry(q[0]!.id);
    api.post.mockImplementationOnce(() => ok());
    expect((await flushQueue()).synced).toBe(1);
  });

  it('sin red / 5xx: se conserva y cuenta el intento; al tope pasa a fallido, no a la basura', async () => {
    await enqueueWrite({ endpoint: '/x', payload: {}, label: 'X', invalidate: [] });
    api.post.mockRejectedValue(sinRed());
    for (let i = 1; i < MAX_RETRIES; i++) {
      await flushQueue();
      const [w] = await readQueue();
      expect(w?.retries).toBe(i);
      expect(w?.failed).toBeUndefined();
    }
    const r = await flushQueue();
    expect(r.failedLabels).toEqual(['X']);
    const [w] = await readQueue();
    expect(w?.failed?.message).toMatch(/intentos/);
  });

  it('409 con Retry-After (la primera copia aún se procesa) es transitorio', async () => {
    await enqueueWrite({ endpoint: '/x', payload: {}, label: 'X', invalidate: [] });
    api.post.mockRejectedValueOnce(httpError(409, 'en proceso', { 'retry-after': '5' }));
    await flushQueue();
    const [w] = await readQueue();
    expect(w?.failed).toBeUndefined();
    expect(w?.retries).toBe(1);
  });

  it('descartar es una decisión explícita', async () => {
    const w = await enqueueWrite({ endpoint: '/x', payload: {}, label: 'X', invalidate: [] });
    await discardEntry(w.id);
    expect(await readQueue()).toHaveLength(0);
  });
});

describe('idempotencia', () => {
  it('cada envío lleva clientRequestId = id de la entrada, el mismo en cada reintento', async () => {
    const w = await enqueueWrite({ endpoint: '/weights', payload: { kg: 300 }, label: 'P', invalidate: [] });
    api.post.mockRejectedValueOnce(sinRed()).mockImplementationOnce(() => ok());
    await flushQueue();
    await flushQueue();
    expect(api.post).toHaveBeenCalledTimes(2);
    for (const call of api.post.mock.calls) {
      expect(call[1]).toEqual({ kg: 300, clientRequestId: w.id });
    }
  });

  it('si la petición en línea se cae a mitad, se encola con el MISMO id', async () => {
    api.post.mockRejectedValueOnce(sinRed());
    const r = await offlineCapablePost('/weights', { kg: 300 }, { label: 'P', invalidate: [] });
    expect(r).toEqual({ queued: true });
    const enviado = api.post.mock.calls[0]?.[1] as { clientRequestId: string };
    const [w] = await readQueue();
    expect(w?.id).toBe(enviado.clientRequestId);
  });

  it('un 400 en línea NO se encola: se le muestra el error al usuario', async () => {
    api.post.mockRejectedValueOnce(httpError(400, 'malo'));
    await expect(offlineCapablePost('/weights', {}, { label: 'P', invalidate: [] })).rejects.toThrow();
    expect(await readQueue()).toHaveLength(0);
  });
});

describe('orden y dependencias', () => {
  it('el pesaje de un animal nuevo espera a que suba su alta', async () => {
    api.online = false;
    const animalId = nuevoId();
    await offlineCapablePost('/farms/f1/animals', { id: animalId, name: 'Lucera' }, {
      label: 'Alta', invalidate: [], provisionalId: animalId,
    });
    await offlineCapablePost('/weights', { animalId, kg: 30 }, { label: 'Pesaje', invalidate: [] });
    api.online = true;

    // El alta falla por red: el pesaje NO se manda (llegaría a un animal inexistente).
    api.post.mockRejectedValueOnce(sinRed());
    await flushQueue();
    expect(api.post).toHaveBeenCalledTimes(1);
    expect(api.post.mock.calls[0]?.[0]).toBe('/farms/f1/animals');
    expect(await readQueue()).toHaveLength(2);

    // Con señal buena salen los dos, en orden.
    api.post.mockReset();
    api.post.mockImplementation(() => ok({ id: animalId }));
    const r = await flushQueue();
    expect(r.synced).toBe(2);
    expect(api.post.mock.calls.map((c) => c[0])).toEqual(['/farms/f1/animals', '/weights']);
  });

  it('si el alta falla de verdad, lo que depende de ella queda esperando (no se manda a ciegas)', async () => {
    const animalId = nuevoId();
    await enqueueWrite({ endpoint: '/farms/f1/animals', payload: { id: animalId }, label: 'Alta', invalidate: [], provisionalId: animalId });
    await enqueueWrite({ endpoint: '/weights', payload: { animalId, kg: 30 }, label: 'Pesaje', invalidate: [] });
    api.post.mockRejectedValueOnce(httpError(400, 'chapeta repetida'));
    await flushQueue();
    expect(api.post).toHaveBeenCalledTimes(1);
    const q = await readQueue();
    expect(q[0]?.failed).toBeDefined();
    expect(q[1]?.failed).toBeUndefined();
  });

  it('con señal, un dato que menciona un alta pendiente va a la cola detrás de ella', async () => {
    api.online = false;
    const animalId = nuevoId();
    await offlineCapablePost('/farms/f1/animals', { id: animalId }, { label: 'Alta', invalidate: [], provisionalId: animalId });
    api.online = true;
    const r = await offlineCapablePost('/weights', { animalId, kg: 30 }, { label: 'Pesaje', invalidate: [] });
    expect(r).toEqual({ queued: true });
    expect(api.post).not.toHaveBeenCalled();
    expect((await readQueue()).map((w) => w.label)).toEqual(['Alta', 'Pesaje']);
  });

  it('si el servidor devuelve otro id (turno ya abierto por otro), se reescriben las siguientes', async () => {
    const provisional = nuevoId();
    await enqueueWrite({
      endpoint: '/milk/sessions', payload: { id: provisional, farmId: 'f1', shift: 'AM' },
      label: 'Turno', invalidate: [], provisionalId: provisional,
    });
    await enqueueWrite({
      endpoint: `/milk/sessions/${provisional}/records`, payload: { records: [{ animalId: 'a1', liters: 9 }] },
      label: 'Litros', invalidate: [],
    });
    api.post.mockImplementationOnce(() => ok({ id: 'ses-real' })).mockImplementationOnce(() => ok({}));
    const r = await flushQueue();
    expect(r.remapped).toEqual({ [provisional]: 'ses-real' });
    expect(api.post.mock.calls[1]?.[0]).toBe('/milk/sessions/ses-real/records');
  });

  it('lo que se apunta MIENTRAS se sube no se pierde', async () => {
    await enqueueWrite({ endpoint: '/a', payload: {}, label: 'A', invalidate: [] });
    api.post.mockImplementationOnce(async () => {
      await enqueueWrite({ endpoint: '/b', payload: {}, label: 'B', invalidate: [] });
      return { data: { data: {} } };
    });
    await flushQueue();
    expect((await readQueue()).map((w) => w.label)).toEqual(['B']);
  });

  it('dos PATCH al mismo registro se fusionan (no se pierde el primer campo)', async () => {
    api.online = false;
    await offlineCapablePatch('/farms/f1/animals/a1', { femaleStatus: 'PREGNANT' }, {
      label: 'Estado', invalidate: [], coalesceKey: 'animal:a1',
    });
    await offlineCapablePatch('/farms/f1/animals/a1', { paddockId: 'p2' }, {
      label: 'Potrero', invalidate: [], coalesceKey: 'animal:a1',
    });
    const q = await readQueue();
    expect(q).toHaveLength(1);
    expect(q[0]?.payload).toEqual({ femaleStatus: 'PREGNANT', paddockId: 'p2' });
  });

  it('con señal, un PATCH con una corrección previa en cola no se adelanta a ella', async () => {
    api.online = false;
    await offlineCapablePatch('/milk/sessions/s1/records', { records: [{ animalId: 'a1', liters: 10 }] }, {
      label: '10 L', invalidate: [], coalesceKey: 'milk:s1:a1',
    });
    api.online = true;
    await offlineCapablePatch('/milk/sessions/s1/records', { records: [{ animalId: 'a1', liters: 12 }] }, {
      label: '12 L', invalidate: [], coalesceKey: 'milk:s1:a1',
    });
    expect(api.patch).not.toHaveBeenCalled();
    const q = await readQueue();
    expect(q).toHaveLength(1);
    expect(q[0]?.payload).toEqual({ records: [{ animalId: 'a1', liters: 12 }] });
  });
});

describe('cuentas', () => {
  it('lo apuntado por otra cuenta no se sube con esta sesión', async () => {
    await enqueueWrite({ endpoint: '/a', payload: {}, label: 'De Ana', invalidate: [] });
    entrar('u-2', 'org-2');
    api.post.mockImplementation(() => ok());
    const r = await flushQueue();
    expect(r.synced).toBe(0);
    expect(api.post).not.toHaveBeenCalled();
    expect(await getQueueState()).toMatchObject({ pending: 0, otherAccounts: 1 });

    entrar();
    expect((await flushQueue()).synced).toBe(1);
  });

  it('las entradas viejas (sin dueño) las adopta la sesión abierta', async () => {
    const { set } = await import('idb-keyval');
    await set('agrotech-sync-queue', [
      { id: 'viejo', endpoint: '/weights', payload: { kg: 1 }, label: 'V', invalidate: [], createdAt: 1, retries: 0 },
    ]);
    api.post.mockImplementation(() => ok());
    expect((await flushQueue()).synced).toBe(1);
  });
});

describe('describirCola (pantalla de Pendientes)', () => {
  it('distingue pendiente, fallido y en espera de otra entrada', async () => {
    const animalId = nuevoId();
    await enqueueWrite({ endpoint: '/farms/f1/animals', payload: { id: animalId }, label: 'Alta', invalidate: [], provisionalId: animalId });
    await enqueueWrite({ endpoint: '/weights', payload: { animalId }, label: 'Pesaje', invalidate: [] });
    await enqueueWrite({ endpoint: '/tasks/t1', payload: {}, label: 'Tarea', invalidate: [] });
    api.post.mockRejectedValueOnce(httpError(400, 'chapeta repetida'));
    api.post.mockImplementation(() => ok());
    await flushQueue();
    const q = await readQueue();
    const d = describirCola(q);
    expect(q.map((w) => d.get(w.id)?.tipo)).toEqual(['fallo', 'bloqueado']);
    expect(d.get(q[1]!.id)).toEqual({ tipo: 'bloqueado', esperaA: 'Alta' });
  });
});

describe('API anterior a la idempotencia', () => {
  it('si el API rechaza clientRequestId, se reintenta sin él en vez de fallar', async () => {
    await enqueueWrite({ endpoint: '/weights', payload: { kg: 300 }, label: 'P', invalidate: [] });
    api.post
      .mockRejectedValueOnce(httpError(400, ['property clientRequestId should not exist'] as unknown as string))
      .mockImplementationOnce(() => ok());
    const r = await flushQueue();
    expect(r.synced).toBe(1);
    expect(api.post.mock.calls[1]?.[1]).toEqual({ kg: 300 });
  });
});
