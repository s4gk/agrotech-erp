import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { JwtPayload } from '../../modules/auth/interfaces/jwt-payload.interface';

/**
 * Autentica el acceso a archivos (fotos de animales, fotos y firmas de
 * peritajes: todo eso es PII o material sensible del cliente) usando la
 * cookie httpOnly `refresh_token`. Se usa la cookie —y NO el header Bearer—
 * porque los archivos se cargan desde etiquetas <img> del frontend, que no
 * pueden enviar `Authorization`. El payload del refresh token incluye
 * `organizationId`, que se inyecta en `req.user` para el control de pertenencia
 * por tenant aguas abajo.
 *
 * La app nativa no tiene esa cookie (su sesión va en el Keychain/Keystore) ni
 * sirve la página desde el servidor, así que pide los archivos con apiClient y
 * el header Bearer del access token. Se acepta ese camino también: es el mismo
 * token que ya autoriza el resto del API.
 */
@Injectable()
export class FileAccessGuard implements CanActivate {
  constructor(
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request & {
      cookies?: Record<string, string>;
      user?: JwtPayload;
    }>();
    const cookie = req.cookies?.['refresh_token'];
    const auth = req.headers?.authorization;
    const bearer = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7).trim() : undefined;
    const token = cookie ?? bearer;
    if (!token) throw new UnauthorizedException('Autenticación requerida para acceder a archivos');
    try {
      // Cada token se verifica con SU secreto: un refresh no vale como Bearer
      // ni un access como cookie.
      const payload = this.jwt.verify<JwtPayload>(token, {
        secret: this.config.getOrThrow<string>(cookie ? 'JWT_REFRESH_SECRET' : 'JWT_ACCESS_SECRET'),
      });
      if (!payload.sub || !payload.organizationId) throw new Error('payload incompleto');
      req.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('Autenticación requerida para acceder a archivos');
    }
  }
}
