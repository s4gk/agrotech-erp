import {
  BadRequestException,
  CallHandler,
  ExecutionContext,
  HttpException,
  HttpStatus,
  Injectable,
  NestInterceptor,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Observable, from, of, throwError } from 'rxjs';
import { catchError, concatMap } from 'rxjs/operators';
import type { Request, Response } from 'express';
import { IdempotencyService } from './idempotency.service';
import type { JwtPayload } from '../../modules/auth/interfaces/jwt-payload.interface';

/** Cabecera alternativa al campo del cuerpo (para clientes que no tocan el payload). */
export const CLIENT_REQUEST_HEADER = 'x-client-request-id';

/** UUID o cualquier id razonable: sin espacios ni nada que ensucie la tabla. */
const ID_VALIDO = /^[A-Za-z0-9_-]{8,100}$/;

const METODOS_DE_ESCRITURA = new Set(['POST', 'PATCH', 'PUT']);

/**
 * Idempotencia para TODA escritura que traiga `clientRequestId`.
 *
 * Se hizo como interceptor global y no campo por campo en cada DTO porque la
 * lista de escrituras encolables crece (pesajes, vacunas, partos, ventas,
 * tareas, ordeño…) y cada tabla con su columna y su índice era una migración
 * por módulo y un sitio más donde olvidarse. Aquí se resuelve una vez.
 *
 * El campo se QUITA del cuerpo antes de la validación: los DTOs tienen
 * `forbidNonWhitelisted`, y no tiene sentido declararlo en cada uno.
 *
 * Orden de Nest: guards → interceptores → pipes → handler. Por eso aquí ya
 * está `req.user` (la deduplicación es por organización) y el cuerpo todavía
 * no pasó por el ValidationPipe.
 */
@Injectable()
export class IdempotencyInterceptor implements NestInterceptor {
  constructor(private readonly idem: IdempotencyService) {}

  async intercept(context: ExecutionContext, next: CallHandler): Promise<Observable<unknown>> {
    if (context.getType() !== 'http') return next.handle();
    const req = context.switchToHttp().getRequest<Request & { user?: JwtPayload }>();
    if (!METODOS_DE_ESCRITURA.has(req.method)) return next.handle();

    const key = extraerClave(req);
    if (key === null) return next.handle();
    if (!ID_VALIDO.test(key)) throw new BadRequestException('clientRequestId inválido');

    const org = req.user?.organizationId;
    // Rutas públicas (login, webhooks): no hay organización por la que
    // deduplicar. El campo ya se quitó del cuerpo; se sigue normal.
    if (!org) return next.handle();

    const path = (req.originalUrl ?? req.url).split('?')[0];
    const res = context.switchToHttp().getResponse<Response>();
    const r = await this.idem.begin(org, key, req.method, path);

    switch (r.kind) {
      case 'unavailable':
        return next.handle();
      case 'replay':
        // Mismo cuerpo que la primera vez; Nest pone el mismo código HTTP
        // porque es el mismo handler.
        res.setHeader('Idempotent-Replayed', 'true');
        return of(r.body);
      case 'in-progress':
        // La primera copia sigue ejecutándose. 409 + Retry-After: la cola lo
        // trata como "intenta en un rato", no como un rechazo.
        res.setHeader('Retry-After', '5');
        throw new HttpException(
          'Esta escritura ya se está procesando; reintenta en unos segundos',
          HttpStatus.CONFLICT,
        );
      case 'mismatch':
        throw new UnprocessableEntityException('clientRequestId ya usado en otra operación');
      case 'new':
        return next.handle().pipe(
          concatMap((body) => from(this.idem.complete(org, key, body).then(() => body))),
          catchError((err) => from(this.idem.release(org, key)).pipe(concatMap(() => throwError(() => err)))),
        );
    }
  }
}

/** Lee la clave (cuerpo o cabecera) y la quita del cuerpo. null si no viene. */
function extraerClave(req: Request): string | null {
  const body = req.body as Record<string, unknown> | undefined;
  let key: unknown = undefined;
  if (body && typeof body === 'object' && !Array.isArray(body) && 'clientRequestId' in body) {
    key = body.clientRequestId;
    delete body.clientRequestId;
  }
  if (key === undefined || key === null || key === '') {
    const h = req.headers[CLIENT_REQUEST_HEADER];
    key = Array.isArray(h) ? h[0] : h;
  }
  if (key === undefined || key === null || key === '') return null;
  return String(key);
}
