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
    const token = req.cookies?.['refresh_token'];
    if (!token) throw new UnauthorizedException('Autenticación requerida para acceder a archivos');
    try {
      const payload = this.jwt.verify<JwtPayload>(token, {
        secret: this.config.getOrThrow<string>('JWT_REFRESH_SECRET'),
      });
      if (!payload.sub || !payload.organizationId) throw new Error('payload incompleto');
      req.user = payload;
      return true;
    } catch {
      throw new UnauthorizedException('Autenticación requerida para acceder a archivos');
    }
  }
}
