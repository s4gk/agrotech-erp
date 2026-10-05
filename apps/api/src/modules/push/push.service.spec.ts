// PushService con Prisma mockeado: sin credenciales registra en log y no
// falla; con canal, envía y borra los tokens que el servicio da por muertos.
import { Test } from '@nestjs/testing';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, Logger } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { PROVEEDORES_PUSH, PushService, ProveedoresPush } from './push.service';

function prismaFalso() {
  return {
    deviceToken: {
      upsert: jest.fn(),
      deleteMany: jest.fn().mockResolvedValue({ count: 1 }),
      findMany: jest.fn(),
    },
  };
}

async function crear(opts: { proveedores?: ProveedoresPush; env?: Record<string, string> } = {}) {
  const prisma = prismaFalso();
  const providers: unknown[] = [
    PushService,
    { provide: PrismaService, useValue: prisma },
    { provide: ConfigService, useValue: { get: (k: string) => opts.env?.[k] } },
  ];
  if (opts.proveedores) providers.push({ provide: PROVEEDORES_PUSH, useValue: opts.proveedores });
  const mod = await Test.createTestingModule({ providers: providers as never[] }).compile();
  return { service: mod.get(PushService), prisma };
}

const MSG = { titulo: 'Retiro ICA', cuerpo: 'La 214 sale de retiro hoy' };

beforeAll(() => {
  jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
});

describe('PushService — registro de dispositivos', () => {
  it('upsert por token: si otro usuario entra en el mismo teléfono, la fila pasa a él', async () => {
    const { service, prisma } = await crear();
    await service.registrar('u2', 'o1', 'tok-1234567890abcdef', 'android');
    expect(prisma.deviceToken.upsert).toHaveBeenCalledWith({
      where: { token: 'tok-1234567890abcdef' },
      create: { userId: 'u2', organizationId: 'o1', token: 'tok-1234567890abcdef', platform: 'android' },
      update: { userId: 'u2', organizationId: 'o1', platform: 'android' },
    });
  });

  it('sin organización (onboarding) no registra', async () => {
    const { service, prisma } = await crear();
    await expect(service.registrar('u1', '', 'tok-1234567890abcdef', 'ios')).rejects.toBeInstanceOf(
      BadRequestException,
    );
    expect(prisma.deviceToken.upsert).not.toHaveBeenCalled();
  });

  it('borrar solo toca los tokens del propio usuario', async () => {
    const { service, prisma } = await crear();
    await service.borrar('u1', 'tok');
    expect(prisma.deviceToken.deleteMany).toHaveBeenCalledWith({ where: { token: 'tok', userId: 'u1' } });
  });
});

describe('PushService — envío', () => {
  it('SIN credenciales: no lanza, cuenta omitidos y deja rastro en el log', async () => {
    const { service, prisma } = await crear({ env: {} });
    prisma.deviceToken.findMany.mockResolvedValue([
      { id: 'd1', token: 'aaaaaaaaaaaaaaaa', platform: 'ios' },
      { id: 'd2', token: 'bbbbbbbbbbbbbbbb', platform: 'android' },
    ]);
    const log = jest.spyOn(Logger.prototype, 'log');

    const r = await service.enviarAOrganizacion('o1', MSG);

    expect(r).toEqual({ enviados: 0, omitidos: 2, invalidos: 0, fallidos: 0 });
    expect(log).toHaveBeenCalledWith(expect.stringContaining('[push sin credenciales]'));
  });

  it('credenciales rotas en el entorno no tumban el arranque', async () => {
    const { service } = await crear({ env: { FCM_SERVICE_ACCOUNT_FILE: '/no/existe.json' } });
    expect(service).toBeDefined();
  });

  it('con canal: envía, y borra el token que el servicio da por desinstalado', async () => {
    const android = { enviar: jest.fn() };
    android.enviar
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: false, tokenInvalido: true })
      .mockResolvedValueOnce({ ok: false, error: 'FCM 500' });
    const { service, prisma } = await crear({ proveedores: { android } });
    prisma.deviceToken.findMany.mockResolvedValue([
      { id: 'd1', token: 't1', platform: 'android' },
      { id: 'd2', token: 't2', platform: 'android' },
      { id: 'd3', token: 't3', platform: 'android' },
      { id: 'd4', token: 't4', platform: 'ios' },
    ]);

    const r = await service.enviarAUsuarios(['u1', 'u2'], MSG);

    expect(prisma.deviceToken.findMany).toHaveBeenCalledWith({ where: { userId: { in: ['u1', 'u2'] } } });
    expect(r).toEqual({ enviados: 1, omitidos: 1, invalidos: 1, fallidos: 1 });
    expect(prisma.deviceToken.deleteMany).toHaveBeenCalledWith({ where: { id: 'd2' } });
    expect(android.enviar).toHaveBeenCalledWith('t1', MSG);
  });

  it('sin destinatarios no consulta nada', async () => {
    const { service, prisma } = await crear();
    await expect(service.enviarAUsuarios([], MSG)).resolves.toMatchObject({ enviados: 0 });
    expect(prisma.deviceToken.findMany).not.toHaveBeenCalled();
  });
});
