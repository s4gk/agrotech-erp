// Tests unitarios de AuthService con PrismaService, JwtService, ConfigService y Redis
// mockeados (sin DB ni Redis reales). Se mockea argon2 para no pagar el hash en cada test.
import { Test } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { BadRequestException, ConflictException, UnauthorizedException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { AuthService } from './auth.service';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS_CLIENT } from '../../config/redis.module';
import { EmailService } from '../email/email.service';
import { UserRole } from '@agrotech/shared';

jest.mock('argon2');

const mockedArgon2 = argon2 as jest.Mocked<typeof argon2>;

type AnyFn = jest.Mock;

function buildModule() {
  const prisma = {
    user: { findUnique: jest.fn() as AnyFn, create: jest.fn() as AnyFn, update: jest.fn() as AnyFn },
    refreshToken: {
      create: jest.fn() as AnyFn,
      findFirst: jest.fn() as AnyFn,
      update: jest.fn() as AnyFn,
      updateMany: jest.fn() as AnyFn,
    },
    organizationUser: { findFirst: jest.fn() as AnyFn },
  };
  const jwt = {
    verify: jest.fn() as AnyFn,
    signAsync: jest.fn() as AnyFn,
  };
  const config = {
    getOrThrow: jest.fn((k: string) => `secret-${k}`),
    get: jest.fn(() => undefined),
  };
  const redis = {
    get: jest.fn() as AnyFn,
    setex: jest.fn() as AnyFn,
    del: jest.fn() as AnyFn,
  };
  const email = {
    send: jest.fn() as AnyFn,
    renderAlertEmail: jest.fn(() => '<html></html>') as AnyFn,
  };
  return { prisma, jwt, config, redis, email };
}

async function createService(deps: ReturnType<typeof buildModule>) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      AuthService,
      { provide: PrismaService, useValue: deps.prisma },
      { provide: JwtService, useValue: deps.jwt },
      { provide: ConfigService, useValue: deps.config },
      { provide: REDIS_CLIENT, useValue: deps.redis },
      { provide: EmailService, useValue: deps.email },
    ],
  }).compile();
  return moduleRef.get(AuthService);
}

describe('AuthService', () => {
  describe('register', () => {
    it('lanza ConflictException si el email ya existe', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue({ id: 'u1', email: 'a@b.co' });
      const service = await createService(deps);

      await expect(
        service.register({ email: 'a@b.co', firstName: 'A', lastName: 'B', password: 'Secret123' } as any),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(deps.prisma.user.create).not.toHaveBeenCalled();
    });

    it('hashea la contraseña con argon2 y crea el usuario', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue(null);
      deps.prisma.user.create.mockResolvedValue({ id: 'u1', email: 'a@b.co' });
      mockedArgon2.hash.mockResolvedValue('HASHED' as any);
      const service = await createService(deps);

      const out = await service.register({
        email: 'a@b.co',
        firstName: 'A',
        lastName: 'B',
        password: 'Secret123',
      } as any);

      expect(mockedArgon2.hash).toHaveBeenCalledWith('Secret123', expect.objectContaining({ type: argon2.argon2id }));
      expect(deps.prisma.user.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ email: 'a@b.co', passwordHash: 'HASHED' }) }),
      );
      expect(out).toEqual({ id: 'u1', email: 'a@b.co' });
    });
  });

  describe('login', () => {
    const baseUser = {
      id: 'u1',
      email: 'a@b.co',
      firstName: 'A',
      lastName: 'B',
      passwordHash: 'HASH',
      mfaEnabled: false,
      mfaSecret: null,
      organizations: [
        { organizationId: 'org1', role: UserRole.OWNER, organization: { country: 'CO' } },
      ],
    };

    it('lanza UnauthorizedException genérica si el usuario no existe', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue(null);
      const service = await createService(deps);

      await expect(service.login({ email: 'x@y.co', password: 'p' } as any, 'UA')).rejects.toThrow(
        'Invalid credentials',
      );
    });

    it('lanza UnauthorizedException genérica si la contraseña es inválida', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue(baseUser);
      mockedArgon2.verify.mockResolvedValue(false);
      const service = await createService(deps);

      const err = await service.login({ email: 'a@b.co', password: 'bad' } as any, 'UA').catch((e) => e);
      expect(err).toBeInstanceOf(UnauthorizedException);
      expect(err.message).toBe('Invalid credentials');
      expect(deps.prisma.refreshToken.create).not.toHaveBeenCalled();
    });

    it('emite tokens cuando la contraseña es correcta (verificada con argon2)', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue(baseUser);
      mockedArgon2.verify.mockResolvedValue(true);
      deps.jwt.signAsync.mockResolvedValueOnce('access').mockResolvedValueOnce('refresh');
      deps.prisma.refreshToken.create.mockResolvedValue({});
      const service = await createService(deps);

      const out: any = await service.login({ email: 'a@b.co', password: 'good' } as any, 'UA');

      expect(mockedArgon2.verify).toHaveBeenCalledWith('HASH', 'good');
      expect(out.accessToken).toBe('access');
      expect(out.refreshToken).toBe('refresh');
      expect(out.organizationId).toBe('org1');
      expect(out.country).toBe('CO');
      expect(out.needsOnboarding).toBe(false);
      expect(deps.prisma.refreshToken.create).toHaveBeenCalledTimes(1);
    });

    it('marca needsOnboarding cuando el usuario no tiene organización', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue({ ...baseUser, organizations: [] });
      mockedArgon2.verify.mockResolvedValue(true);
      deps.jwt.signAsync.mockResolvedValue('tok');
      deps.prisma.refreshToken.create.mockResolvedValue({});
      const service = await createService(deps);

      const out: any = await service.login({ email: 'a@b.co', password: 'good' } as any, 'UA');
      expect(out.needsOnboarding).toBe(true);
      expect(out.organizationId).toBeNull();
    });

    it('MFA: devuelve {mfaRequired:true} sin tokens si falta el código', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue({ ...baseUser, mfaEnabled: true, mfaSecret: 'enc' });
      mockedArgon2.verify.mockResolvedValue(true);
      const service = await createService(deps);

      const out: any = await service.login({ email: 'a@b.co', password: 'good' } as any, 'UA');
      expect(out).toEqual({ mfaRequired: true });
      expect(deps.jwt.signAsync).not.toHaveBeenCalled();
      expect(deps.prisma.refreshToken.create).not.toHaveBeenCalled();
    });
  });

  describe('refresh', () => {
    const payload = { sub: 'u1', email: 'a@b.co', organizationId: 'org1', role: UserRole.OWNER, country: 'CO' };

    it('rechaza un refresh token con firma inválida', async () => {
      const deps = buildModule();
      deps.jwt.verify.mockImplementation(() => {
        throw new Error('bad sig');
      });
      const service = await createService(deps);

      await expect(service.refresh('rawtoken')).rejects.toThrow('Invalid refresh token');
    });

    it('rechaza un refresh token en la blacklist de Redis (revocado)', async () => {
      const deps = buildModule();
      deps.jwt.verify.mockReturnValue(payload);
      deps.redis.get.mockResolvedValue('1');
      const service = await createService(deps);

      await expect(service.refresh('rawtoken')).rejects.toThrow('Token revoked');
      expect(deps.prisma.refreshToken.findFirst).not.toHaveBeenCalled();
    });

    it('rechaza si no hay registro vigente en BD (jti inválido/no encontrado)', async () => {
      const deps = buildModule();
      deps.jwt.verify.mockReturnValue(payload);
      deps.redis.get.mockResolvedValue(null);
      deps.prisma.refreshToken.findFirst.mockResolvedValue(null);
      const service = await createService(deps);

      await expect(service.refresh('rawtoken')).rejects.toThrow('Refresh token expired or invalid');
    });

    it('rechaza y revoca si la membresía fue revocada en la organización', async () => {
      const deps = buildModule();
      deps.jwt.verify.mockReturnValue(payload);
      deps.redis.get.mockResolvedValue(null);
      deps.prisma.refreshToken.findFirst.mockResolvedValue({
        id: 'rt1',
        expiresAt: new Date(Date.now() + 86400000),
      });
      deps.prisma.organizationUser.findFirst.mockResolvedValue(null);
      deps.prisma.refreshToken.update.mockResolvedValue({});
      const service = await createService(deps);

      await expect(service.refresh('rawtoken')).rejects.toThrow('Membership revoked');
      expect(deps.prisma.refreshToken.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'rt1' }, data: { revokedAt: expect.any(Date) } }),
      );
    });

    it('rechaza por doble uso si la rotación atómica no revoca ninguna fila', async () => {
      const deps = buildModule();
      deps.jwt.verify.mockReturnValue(payload);
      deps.redis.get.mockResolvedValue(null);
      deps.prisma.refreshToken.findFirst.mockResolvedValue({
        id: 'rt1',
        expiresAt: new Date(Date.now() + 86400000),
      });
      deps.prisma.organizationUser.findFirst.mockResolvedValue({
        role: UserRole.OWNER,
        organization: { country: 'CO' },
      });
      deps.prisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });
      const service = await createService(deps);

      await expect(service.refresh('rawtoken')).rejects.toThrow('Refresh token already used');
      expect(deps.jwt.signAsync).not.toHaveBeenCalled();
    });

    it('rota y emite nuevos tokens en el camino feliz, con rol/país frescos de la membresía', async () => {
      const deps = buildModule();
      deps.jwt.verify.mockReturnValue(payload);
      deps.redis.get.mockResolvedValue(null);
      deps.prisma.refreshToken.findFirst.mockResolvedValue({
        id: 'rt1',
        expiresAt: new Date(Date.now() + 86400000),
      });
      deps.prisma.organizationUser.findFirst.mockResolvedValue({
        role: UserRole.FOREMAN,
        organization: { country: 'PE' },
      });
      deps.prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });
      deps.jwt.signAsync.mockResolvedValueOnce('newAccess').mockResolvedValueOnce('newRefresh');
      deps.prisma.refreshToken.create.mockResolvedValue({});
      const service = await createService(deps);

      const out = await service.refresh('rawtoken');
      expect(out).toEqual({ accessToken: 'newAccess', refreshToken: 'newRefresh' });
      // El refresh nuevo se firma con el rol/país frescos de la membresía, no los del token.
      const refreshSignCall = deps.jwt.signAsync.mock.calls[1][0];
      expect(refreshSignCall.role).toBe(UserRole.FOREMAN);
      expect(refreshSignCall.country).toBe('PE');
      expect(deps.prisma.refreshToken.create).toHaveBeenCalledTimes(1);
    });
  });

  describe('forgotPassword', () => {
    it('responde {ok:true} sin enviar correo si el usuario no existe (anti-enumeración)', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue(null);
      const service = await createService(deps);

      const out = await service.forgotPassword('nadie@x.co');
      expect(out).toEqual({ ok: true });
      expect(deps.email.send).not.toHaveBeenCalled();
      expect(deps.redis.setex).not.toHaveBeenCalled();
    });

    it('no envía correo si la cuenta está inactiva', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue({ id: 'u1', email: 'a@b.co', isActive: false });
      const service = await createService(deps);

      const out = await service.forgotPassword('a@b.co');
      expect(out).toEqual({ ok: true });
      expect(deps.email.send).not.toHaveBeenCalled();
    });

    it('guarda el HASH del token en Redis con TTL y envía el enlace por correo', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue({
        id: 'u1',
        email: 'a@b.co',
        firstName: 'Ana',
        isActive: true,
      });
      (deps.config.get as jest.Mock).mockImplementation((k: string) =>
        k === 'FRONTEND_URL' ? 'https://app.test/' : undefined,
      );
      const service = await createService(deps);

      const out = await service.forgotPassword('a@b.co');
      expect(out).toEqual({ ok: true });

      // El token NO se guarda en claro: la key es `pwreset:<sha256hex>` (64 hex).
      const [key, ttl, userId] = deps.redis.setex.mock.calls[0];
      expect(key).toMatch(/^pwreset:[a-f0-9]{64}$/);
      expect(ttl).toBe(30 * 60);
      expect(userId).toBe('u1');

      // El correo lleva un enlace con el token en claro (no el hash) y sin doble slash.
      const sent = deps.email.send.mock.calls[0][0];
      expect(sent.to).toBe('a@b.co');
      const linkArg = deps.email.renderAlertEmail.mock.calls[0][0].link as string;
      expect(linkArg).toMatch(/^https:\/\/app\.test\/reset-password\?token=[a-f0-9]{64}$/);
    });
  });

  describe('resetPassword', () => {
    it('lanza BadRequest si el token no existe o expiró', async () => {
      const deps = buildModule();
      deps.redis.get.mockResolvedValue(null);
      const service = await createService(deps);

      await expect(service.resetPassword('rawtoken', 'NewPass123')).rejects.toThrow(
        /inválido o ya expiró/,
      );
      expect(deps.prisma.user.update).not.toHaveBeenCalled();
    });

    it('consume el token, re-hashea la contraseña y revoca todas las sesiones', async () => {
      const deps = buildModule();
      deps.redis.get.mockResolvedValue('u1');
      mockedArgon2.hash.mockResolvedValue('NEWHASH' as any);
      deps.prisma.user.update.mockResolvedValue({});
      deps.prisma.refreshToken.updateMany.mockResolvedValue({ count: 2 });
      const service = await createService(deps);

      const out = await service.resetPassword('rawtoken', 'NewPass123');
      expect(out).toEqual({ ok: true });

      // El token se borra (un solo uso) ANTES de tocar la contraseña.
      expect(deps.redis.del).toHaveBeenCalledTimes(1);
      expect(mockedArgon2.hash).toHaveBeenCalledWith('NewPass123', expect.objectContaining({ type: argon2.argon2id }));
      expect(deps.prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'u1' }, data: { passwordHash: 'NEWHASH' } }),
      );
      // Cambiar la contraseña cierra las demás sesiones.
      expect(deps.prisma.refreshToken.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({ where: { userId: 'u1', revokedAt: null } }),
      );
    });
  });

  describe('updateProfile', () => {
    it('recorta el nombre y traduce el teléfono vacío a null', async () => {
      const deps = buildModule();
      deps.prisma.user.update.mockResolvedValue({ id: 'u1' });
      const service = await createService(deps);

      await service.updateProfile('u1', { firstName: '  Juan  ', phone: '' });

      expect(deps.prisma.user.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'u1' },
          // El apellido no venía: no se toca. El teléfono vacío borra el dato.
          data: { firstName: 'Juan', phone: null },
        }),
      );
    });

    it('sin campos no escribe nada y devuelve la ficha tal cual', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue({ id: 'u1', email: 'a@b.co' });
      const service = await createService(deps);

      const out = await service.updateProfile('u1', {});
      expect(deps.prisma.user.update).not.toHaveBeenCalled();
      expect(out).toEqual({ id: 'u1', email: 'a@b.co' });
    });
  });

  describe('changePassword', () => {
    it('rechaza si la contraseña actual no coincide', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue({ id: 'u1', passwordHash: 'HASH' });
      mockedArgon2.verify.mockResolvedValue(false as any);
      const service = await createService(deps);

      await expect(service.changePassword('u1', 'mala', 'NuevaPass1')).rejects.toBeInstanceOf(
        UnauthorizedException,
      );
      expect(deps.prisma.user.update).not.toHaveBeenCalled();
    });

    it('rechaza si la nueva es igual a la actual', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue({ id: 'u1', passwordHash: 'HASH' });
      mockedArgon2.verify.mockResolvedValue(true as any);
      const service = await createService(deps);

      await expect(service.changePassword('u1', 'MismaPass1', 'MismaPass1')).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(deps.prisma.user.update).not.toHaveBeenCalled();
    });

    it('re-hashea y NO cierra las demás sesiones', async () => {
      const deps = buildModule();
      deps.prisma.user.findUnique.mockResolvedValue({ id: 'u1', passwordHash: 'HASH' });
      mockedArgon2.verify.mockResolvedValue(true as any);
      mockedArgon2.hash.mockResolvedValue('NEWHASH' as any);
      deps.prisma.user.update.mockResolvedValue({});
      const service = await createService(deps);

      await expect(service.changePassword('u1', 'Vieja123', 'Nueva1234')).resolves.toEqual({
        ok: true,
      });
      expect(deps.prisma.user.update).toHaveBeenCalledWith({
        where: { id: 'u1' },
        data: { passwordHash: 'NEWHASH' },
      });
      // A diferencia de resetPassword: aquí el usuario ya demostró saber la
      // contraseña vieja, así que no se le echa de sus otros dispositivos.
      expect(deps.prisma.refreshToken.updateMany).not.toHaveBeenCalled();
    });
  });
});
