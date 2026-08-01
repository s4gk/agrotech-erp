import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';
import * as crypto from 'crypto';

/** Comparación en tiempo constante (evita timing attacks). False si difieren longitudes. */
function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Protege /metrics con un token estático (header `Authorization: Bearer <METRICS_TOKEN>`
 * o `?token=`), pensado para el scraper de Prometheus. Si METRICS_TOKEN no está
 * configurado, el endpoint queda CERRADO por defecto (no se expone público).
 */
@Injectable()
export class MetricsTokenGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.config.get<string>('METRICS_TOKEN');
    if (!expected) throw new UnauthorizedException('Metrics endpoint disabled');

    const req = context.switchToHttp().getRequest<Request>();
    const header = req.headers.authorization;
    const bearer = header?.startsWith('Bearer ') ? header.slice(7) : undefined;
    const provided = bearer ?? (req.query.token as string | undefined);

    if (!provided || !safeEqual(provided, expected)) {
      throw new UnauthorizedException('Invalid metrics token');
    }
    return true;
  }
}
