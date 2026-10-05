import { UnauthorizedException, type ExecutionContext } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import { FileAccessGuard } from './file-access.guard';

const SECRETOS: Record<string, string> = {
  JWT_REFRESH_SECRET: 'secreto-refresh',
  JWT_ACCESS_SECRET: 'secreto-access',
};

function contexto(req: Record<string, unknown>): ExecutionContext {
  return { switchToHttp: () => ({ getRequest: () => req }) } as unknown as ExecutionContext;
}

describe('FileAccessGuard', () => {
  const jwt = new JwtService();
  const config = { getOrThrow: (k: string) => SECRETOS[k] } as unknown as ConfigService;
  const guard = new FileAccessGuard(jwt, config);
  const payload = { sub: 'u1', email: 'a@b.co', organizationId: 'org1', role: 'OWNER' };

  it('acepta la cookie de refresh (la web)', () => {
    const token = jwt.sign(payload, { secret: SECRETOS.JWT_REFRESH_SECRET });
    const req: Record<string, unknown> = { cookies: { refresh_token: token }, headers: {} };
    expect(guard.canActivate(contexto(req))).toBe(true);
    expect((req.user as { organizationId: string }).organizationId).toBe('org1');
  });

  it('acepta el Bearer del access token (la app nativa)', () => {
    const token = jwt.sign(payload, { secret: SECRETOS.JWT_ACCESS_SECRET });
    const req: Record<string, unknown> = { headers: { authorization: `Bearer ${token}` } };
    expect(guard.canActivate(contexto(req))).toBe(true);
  });

  it('no deja pasar un refresh token como Bearer', () => {
    const token = jwt.sign(payload, { secret: SECRETOS.JWT_REFRESH_SECRET });
    const req = { headers: { authorization: `Bearer ${token}` } };
    expect(() => guard.canActivate(contexto(req))).toThrow(UnauthorizedException);
  });

  it('sin credenciales, 401', () => {
    expect(() => guard.canActivate(contexto({ headers: {} }))).toThrow(UnauthorizedException);
  });
});
