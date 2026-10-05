// Tests de la idempotencia de escrituras. Lo que protegen: que la cola offline
// del teléfono pueda reintentar un pesaje (o un parto, o una venta) todas las
// veces que haga falta sin que aparezca dos veces en el hato.
import { BadRequestException, HttpException, UnprocessableEntityException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { lastValueFrom, of, throwError } from 'rxjs';
import { IdempotencyInterceptor } from './idempotency.interceptor';
import { IdempotencyService, STALE_PENDING_MS } from './idempotency.service';

const ORG = 'org-1';
const KEY = '3f2b8c1e-1111-4222-8333-444455556666';

function p2002() {
  return new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: 'x' });
}

/** Prisma en memoria con lo justo para la tabla client_requests. */
function buildPrisma() {
  const rows = new Map<string, any>();
  const k = (o: string, c: string) => `${o}|${c}`;
  return {
    rows,
    clientRequest: {
      create: jest.fn(async ({ data }: any) => {
        const id = k(data.organizationId, data.clientRequestId);
        if (rows.has(id)) throw p2002();
        const row = { id, ...data, createdAt: new Date(), responseBody: null };
        rows.set(id, row);
        return row;
      }),
      findUnique: jest.fn(async ({ where }: any) => {
        const w = where.organizationId_clientRequestId;
        return rows.get(k(w.organizationId, w.clientRequestId)) ?? null;
      }),
      update: jest.fn(async ({ where, data }: any) => {
        const w = where.organizationId_clientRequestId;
        const row = rows.get(k(w.organizationId, w.clientRequestId));
        Object.assign(row, data);
        return row;
      }),
      updateMany: jest.fn(async ({ where, data }: any) => {
        const row = rows.get(where.id);
        if (!row || row.status !== where.status || row.createdAt !== where.createdAt) return { count: 0 };
        Object.assign(row, data);
        return { count: 1 };
      }),
      deleteMany: jest.fn(async ({ where }: any) => {
        const id = k(where.organizationId, where.clientRequestId);
        const row = rows.get(id);
        if (row && row.status === where.status) {
          rows.delete(id);
          return { count: 1 };
        }
        return { count: 0 };
      }),
    },
  };
}

function ctx(body: any, opts: { method?: string; url?: string; org?: string | null; headers?: any } = {}) {
  const res = { setHeader: jest.fn() };
  const req = {
    method: opts.method ?? 'POST',
    originalUrl: opts.url ?? '/api/v1/weights',
    body,
    headers: opts.headers ?? {},
    user: opts.org === null ? undefined : { organizationId: opts.org ?? ORG },
  };
  const context: any = {
    getType: () => 'http',
    switchToHttp: () => ({ getRequest: () => req, getResponse: () => res }),
  };
  return { context, req, res };
}

function setup() {
  const prisma = buildPrisma();
  const service = new IdempotencyService(prisma as any);
  const interceptor = new IdempotencyInterceptor(service);
  return { prisma, service, interceptor };
}

async function run(interceptor: IdempotencyInterceptor, c: any, handler: () => any) {
  const obs = await interceptor.intercept(c, { handle: handler });
  return lastValueFrom(obs);
}

describe('IdempotencyInterceptor', () => {
  it('sin clientRequestId no toca nada', async () => {
    const { interceptor, prisma } = setup();
    const handler = jest.fn(() => of({ id: 'w1' }));
    const out = await run(interceptor, ctx({ kg: 300 }).context, handler);
    expect(out).toEqual({ id: 'w1' });
    expect(prisma.clientRequest.create).not.toHaveBeenCalled();
  });

  it('quita el campo del cuerpo antes de la validación (forbidNonWhitelisted)', async () => {
    const { interceptor } = setup();
    const c = ctx({ kg: 300, clientRequestId: KEY });
    await run(interceptor, c.context, () => of({ id: 'w1' }));
    expect(c.req.body).toEqual({ kg: 300 });
  });

  it('el reintento devuelve el MISMO registro sin volver a ejecutar el handler', async () => {
    const { interceptor } = setup();
    const handler = jest.fn(() => of({ id: 'w1', kg: '300.5' }));

    const primera = await run(interceptor, ctx({ clientRequestId: KEY }).context, handler);
    const c2 = ctx({ clientRequestId: KEY });
    const segunda = await run(interceptor, c2.context, handler);

    expect(handler).toHaveBeenCalledTimes(1);
    expect(segunda).toEqual(primera);
    expect(c2.res.setHeader).toHaveBeenCalledWith('Idempotent-Replayed', 'true');
  });

  it('deduplica por organización: el mismo id en otra organización es otra escritura', async () => {
    const { interceptor } = setup();
    const handler = jest.fn(() => of({ id: 'x' }));
    await run(interceptor, ctx({ clientRequestId: KEY }).context, handler);
    await run(interceptor, ctx({ clientRequestId: KEY }, { org: 'org-2' }).context, handler);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('acepta la clave por cabecera', async () => {
    const { interceptor } = setup();
    const handler = jest.fn(() => of({ id: 'w1' }));
    await run(interceptor, ctx({}, { headers: { 'x-client-request-id': KEY } }).context, handler);
    await run(interceptor, ctx({}, { headers: { 'x-client-request-id': KEY } }).context, handler);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('si el handler falla, libera el id y el reintento se ejecuta de verdad', async () => {
    const { interceptor, prisma } = setup();
    const falla = () => throwError(() => new BadRequestException('animal inexistente'));
    await expect(run(interceptor, ctx({ clientRequestId: KEY }).context, falla)).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.rows.size).toBe(0);

    const handler = jest.fn(() => of({ id: 'w1' }));
    await run(interceptor, ctx({ clientRequestId: KEY }).context, handler);
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it('mientras la primera copia corre, la segunda recibe 409 con Retry-After', async () => {
    const { interceptor, prisma } = setup();
    prisma.rows.set(`${ORG}|${KEY}`, {
      id: `${ORG}|${KEY}`, method: 'POST', path: '/api/v1/weights', status: 'PENDING', createdAt: new Date(),
    });
    const c = ctx({ clientRequestId: KEY });
    const handler = jest.fn(() => of({}));
    const err = await run(interceptor, c.context, handler).catch((e) => e);
    expect(err).toBeInstanceOf(HttpException);
    expect((err as HttpException).getStatus()).toBe(409);
    expect(c.res.setHeader).toHaveBeenCalledWith('Retry-After', '5');
    expect(handler).not.toHaveBeenCalled();
  });

  it('una copia PENDING abandonada (proceso caído) se retoma', async () => {
    const { interceptor, prisma } = setup();
    prisma.rows.set(`${ORG}|${KEY}`, {
      id: `${ORG}|${KEY}`, method: 'POST', path: '/api/v1/weights', status: 'PENDING',
      createdAt: new Date(Date.now() - STALE_PENDING_MS - 1000),
    });
    const handler = jest.fn(() => of({ id: 'w1' }));
    await run(interceptor, ctx({ clientRequestId: KEY }).context, handler);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(prisma.rows.get(`${ORG}|${KEY}`).status).toBe('DONE');
  });

  it('el mismo id en otra ruta es un error del cliente (422), no un reintento', async () => {
    const { interceptor } = setup();
    await run(interceptor, ctx({ clientRequestId: KEY }).context, () => of({ id: 'w1' }));
    await expect(
      run(interceptor, ctx({ clientRequestId: KEY }, { url: '/api/v1/sales' }).context, () => of({})),
    ).rejects.toBeInstanceOf(UnprocessableEntityException);
  });

  it('rechaza ids con basura', async () => {
    const { interceptor } = setup();
    await expect(
      run(interceptor, ctx({ clientRequestId: 'a b' }).context, () => of({})),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('sin la migración aplicada sigue funcionando (sin deduplicar) en vez de dar 500', async () => {
    const { interceptor, prisma } = setup();
    prisma.clientRequest.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('no table', { code: 'P2021', clientVersion: 'x' }),
    );
    const handler = jest.fn(() => of({ id: 'w1' }));
    await run(interceptor, ctx({ clientRequestId: KEY }).context, handler);
    await run(interceptor, ctx({ clientRequestId: KEY }).context, handler);
    expect(handler).toHaveBeenCalledTimes(2);
  });

  it('GET no participa', async () => {
    const { interceptor, prisma } = setup();
    await run(interceptor, ctx(undefined, { method: 'GET' }).context, () => of([]));
    expect(prisma.clientRequest.create).not.toHaveBeenCalled();
  });
});
