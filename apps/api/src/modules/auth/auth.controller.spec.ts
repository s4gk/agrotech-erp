// Transporte del refresh token: cookie (web) vs. cuerpo (app nativa, opt-in).
// El service va mockeado: la rotación con jti y la revalidación de membresía
// ya están probadas en auth.service.spec.ts; aquí se prueba que el controlador
// no las salta y que el token sale SOLO por donde corresponde.
import { UnauthorizedException, ValidationPipe, BadRequestException } from '@nestjs/common';
import type { Request, Response } from 'express';
import { AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshDto } from './dto/refresh.dto';

function crear() {
  const service = {
    login: jest.fn(),
    refresh: jest.fn(),
    logout: jest.fn(),
  };
  const controller = new AuthController(service as unknown as AuthService);
  const res = { cookie: jest.fn(), clearCookie: jest.fn() };
  return { service, controller, res: res as unknown as Response & typeof res };
}

const req = (cookies: Record<string, string> = {}, ua = 'jest') =>
  ({ cookies, headers: { 'user-agent': ua } }) as unknown as Request;

const sesion = {
  accessToken: 'AT',
  refreshToken: 'RT',
  needsOnboarding: false,
  user: { id: 'u1', email: 'a@b.co', firstName: 'A', lastName: 'B' },
  organizationId: 'o1',
  country: 'CO',
  role: 'OWNER',
};

// Misma configuración que main.ts: lo que el DTO no declara, se rechaza.
const pipe = new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true });
const validar = <T>(metatype: new () => T, value: unknown) =>
  pipe.transform(value, { type: 'body', metatype }) as Promise<T>;

describe('AuthController — transporte del refresh token', () => {
  describe('login', () => {
    it('web (sin client): cookie httpOnly y el refresh NO va en el cuerpo', async () => {
      const { service, controller, res } = crear();
      service.login.mockResolvedValue(sesion);

      const out = await controller.login({ email: 'a@b.co', password: 'x'.repeat(8) }, req(), res);

      expect(res.cookie).toHaveBeenCalledWith('refresh_token', 'RT', expect.objectContaining({ httpOnly: true }));
      expect(out).not.toHaveProperty('refreshToken');
      expect(out).toMatchObject({ accessToken: 'AT', role: 'OWNER' });
    });

    it('nativa (client=native): refresh en el cuerpo y SIN cookie', async () => {
      const { service, controller, res } = crear();
      service.login.mockResolvedValue(sesion);

      const out = await controller.login(
        { email: 'a@b.co', password: 'x'.repeat(8), client: 'native' },
        req(),
        res,
      );

      expect(out).toMatchObject({ accessToken: 'AT', refreshToken: 'RT' });
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('MFA pendiente: ni cookie ni token, también en nativa', async () => {
      const { service, controller, res } = crear();
      service.login.mockResolvedValue({ mfaRequired: true });

      const out = await controller.login(
        { email: 'a@b.co', password: 'x'.repeat(8), client: 'native' },
        req(),
        res,
      );

      expect(out).toEqual({ mfaRequired: true });
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('el DTO solo acepta client="native"', async () => {
      const base = { email: 'a@b.co', password: 'x'.repeat(8) };
      await expect(validar(LoginDto, { ...base, client: 'native' })).resolves.toBeInstanceOf(LoginDto);
      await expect(validar(LoginDto, { ...base, client: 'web' })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('refresh', () => {
    it('web: lee la cookie, rota con el service y devuelve el nuevo en la cookie (no en el cuerpo)', async () => {
      const { service, controller, res } = crear();
      service.refresh.mockResolvedValue({ accessToken: 'AT2', refreshToken: 'RT2' });

      const out = await controller.refresh({}, req({ refresh_token: 'RT' }), res);

      expect(service.refresh).toHaveBeenCalledWith('RT');
      expect(res.cookie).toHaveBeenCalledWith('refresh_token', 'RT2', expect.anything());
      expect(out).toEqual({ accessToken: 'AT2' });
    });

    it('nativa: lee el cuerpo, rota con el MISMO service y devuelve el nuevo en el cuerpo', async () => {
      const { service, controller, res } = crear();
      service.refresh.mockResolvedValue({ accessToken: 'AT2', refreshToken: 'RT2' });

      const out = await controller.refresh({ refreshToken: 'RT' }, req(), res);

      expect(service.refresh).toHaveBeenCalledWith('RT');
      expect(out).toEqual({ accessToken: 'AT2', refreshToken: 'RT2' });
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('con cookie y cuerpo, gana el cuerpo y la cookie no se toca', async () => {
      const { service, controller, res } = crear();
      service.refresh.mockResolvedValue({ accessToken: 'AT2', refreshToken: 'RT2' });

      await controller.refresh({ refreshToken: 'NATIVO' }, req({ refresh_token: 'COOKIE' }), res);

      expect(service.refresh).toHaveBeenCalledWith('NATIVO');
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('sin cookie ni cuerpo: 401 sin llamar al service', async () => {
      const { service, controller, res } = crear();
      await expect(controller.refresh({}, req(), res)).rejects.toBeInstanceOf(UnauthorizedException);
      expect(service.refresh).not.toHaveBeenCalled();
    });

    it('los rechazos del service (reuso, membresía revocada) se propagan igual en nativa', async () => {
      const { service, controller, res } = crear();
      service.refresh.mockRejectedValue(new UnauthorizedException('Refresh token already used'));

      await expect(controller.refresh({ refreshToken: 'RT' }, req(), res)).rejects.toThrow(
        'Refresh token already used',
      );
      expect(res.cookie).not.toHaveBeenCalled();
    });

    it('el DTO acepta {} (web) y {refreshToken} (nativa), y rechaza campos de más', async () => {
      await expect(validar(RefreshDto, {})).resolves.toBeInstanceOf(RefreshDto);
      await expect(validar(RefreshDto, { refreshToken: 'abc' })).resolves.toBeInstanceOf(RefreshDto);
      await expect(validar(RefreshDto, { refreshToken: 'x'.repeat(5000) })).rejects.toBeInstanceOf(
        BadRequestException,
      );
      await expect(validar(RefreshDto, { otro: 1 })).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('logout', () => {
    it('nativa: revoca el token del cuerpo', async () => {
      const { service, controller, res } = crear();
      await controller.logout({ refreshToken: 'RT' }, req(), res);
      expect(service.logout).toHaveBeenCalledWith('RT');
    });

    it('web: revoca el de la cookie y la borra', async () => {
      const { service, controller, res } = crear();
      await controller.logout({}, req({ refresh_token: 'RTC' }), res);
      expect(service.logout).toHaveBeenCalledWith('RTC');
      expect(res.clearCookie).toHaveBeenCalled();
    });
  });
});
