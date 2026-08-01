import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  Logger,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { validateRequest } from 'twilio';

/**
 * Valida la firma `X-Twilio-Signature` de cada webhook entrante para evitar
 * spoofing (cualquiera que conozca la URL podría falsificar nacimientos o
 * ventas). Twilio firma con HMAC-SHA1 sobre: URL pública exacta + todos los
 * parámetros del POST ordenados, usando el AUTH_TOKEN como clave secreta.
 *
 * Punto delicado: detrás de un reverse proxy `req.protocol`/`req.host` no son
 * fiables (el proxy termina TLS). Por eso reconstruimos la URL contra una base
 * pública configurada (WHATSAPP_WEBHOOK_BASE_URL) + `req.originalUrl`. Esa base
 * debe ser EXACTAMENTE la URL que configuraste en la consola de Twilio.
 */
@Injectable()
export class TwilioSignatureGuard implements CanActivate {
  private readonly logger = new Logger(TwilioSignatureGuard.name);
  private readonly authToken?: string;
  private readonly baseUrl?: string;
  private readonly isProd: boolean;

  constructor(config: ConfigService) {
    this.authToken = config.get<string>('TWILIO_AUTH_TOKEN');
    // Sin barra final: "https://erp.vestel.com.co"
    this.baseUrl = config.get<string>('WHATSAPP_WEBHOOK_BASE_URL')?.replace(/\/+$/, '');
    this.isProd = config.get<string>('NODE_ENV') === 'production';
  }

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();

    if (!this.authToken) {
      // Fail-closed en producción: sin secreto no podemos verificar nada.
      if (this.isProd) {
        this.logger.error('TWILIO_AUTH_TOKEN ausente: se rechaza el webhook.');
        throw new ForbiddenException('Webhook no verificable');
      }
      this.logger.warn('TWILIO_AUTH_TOKEN ausente: validación de firma OMITIDA (solo dev).');
      return true;
    }

    const signature = req.header('x-twilio-signature');
    if (!signature) {
      throw new ForbiddenException('Falta la firma de Twilio');
    }

    const url = this.buildPublicUrl(req);
    // El cuerpo urlencoded ya viene parseado por el body-parser de Express.
    const params = (req.body ?? {}) as Record<string, string>;

    const valid = validateRequest(this.authToken, signature, url, params);
    if (!valid) {
      this.logger.warn(`Firma de Twilio inválida para URL=${url}`);
      throw new ForbiddenException('Firma de Twilio inválida');
    }
    return true;
  }

  private buildPublicUrl(req: Request): string {
    if (this.baseUrl) {
      return `${this.baseUrl}${req.originalUrl}`;
    }
    // Fallback (dev / sin proxy): confía en los headers de la petición.
    const proto = req.header('x-forwarded-proto') ?? req.protocol;
    const host = req.header('x-forwarded-host') ?? req.get('host');
    return `${proto}://${host}${req.originalUrl}`;
  }
}
