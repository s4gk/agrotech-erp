import {
  Body,
  Controller,
  ForbiddenException,
  Headers,
  HttpCode,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
  UseGuards,
  UsePipes,
  ValidationPipe,
} from '@nestjs/common';
import type { RawBodyRequest } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { TwilioSignatureGuard } from './guards/twilio-signature.guard';
import { TwilioWebhookDto } from './dto/twilio-webhook.dto';
import { WhatsappAgentService } from './whatsapp-agent.service';
import { AgroAgentService } from './engine/agro-agent.service';

/**
 * Webhook de WhatsApp (Twilio). URL pública a configurar en la consola de Twilio:
 *   POST {WHATSAPP_WEBHOOK_BASE_URL}/api/v1/whatsapp-agent/inbound
 *
 * Endurecimiento:
 * - TwilioSignatureGuard valida la firma HMAC ANTES de tocar lógica de negocio.
 * - Respondemos 200 + TwiML vacío de inmediato y procesamos en segundo plano
 *   (fire-and-forget). Twilio considera fallido cualquier webhook que tarde > 15s
 *   o no responda 2xx, y reintenta; el trabajo pesado (descarga + Whisper + LLM)
 *   no cabe en ese presupuesto.
 * - Usamos @Res() para emitir XML crudo y saltarnos el TransformInterceptor
 *   global (que envolvería la respuesta en {data}).
 *
 * Nota: este controller NO usa JwtAuthGuard. La "autenticación" es la firma de
 * Twilio + la resolución zero-click del remitente dentro del servicio.
 */
@ApiExcludeController()
@Controller({ path: 'whatsapp-agent', version: '1' })
export class WhatsappAgentController {
  constructor(
    private readonly service: WhatsappAgentService,
    private readonly engine: AgroAgentService,
  ) {}

  /**
   * Webhook de Kapso. URL a configurar en el panel de Kapso:
   *   POST {WHATSAPP_WEBHOOK_BASE_URL}/api/v1/whatsapp-agent/kapso
   *
   * La firma (X-Webhook-Signature, HMAC-SHA256 del cuerpo crudo con
   * KAPSO_WEBHOOK_SECRET) se valida antes de procesar nada. El mensaje se
   * atiende en segundo plano: se responde 200 de inmediato.
   *
   * SkipThrottle: todos los webhooks llegan desde las mismas IPs de Kapso; el
   * límite global por IP cortaría la conversación de toda la finca. El motor ya
   * aplica su propio rate-limit por usuario.
   */
  @Post('kapso')
  @HttpCode(200)
  @SkipThrottle()
  kapso(
    @Req() req: RawBodyRequest<Request>,
    @Headers('x-webhook-signature') signature?: string,
  ): { ok: true } {
    if (!this.engine.usesKapso) {
      throw new ServiceUnavailableException('El agente de WhatsApp por Kapso no está activo');
    }
    if (!this.engine.handleKapsoWebhook(req.rawBody, signature)) {
      throw new ForbiddenException('Firma de Kapso inválida');
    }
    return { ok: true };
  }

  @Post('inbound')
  @HttpCode(200)
  @UseGuards(TwilioSignatureGuard)
  // El ValidationPipe global usa forbidNonWhitelisted:true; Twilio envía decenas
  // de campos extra (AccountSid, SmsStatus, etc.) que harían fallar la validación.
  // Aquí relajamos a sólo whitelist (descarta lo no declarado, no lo rechaza).
  @UsePipes(new ValidationPipe({ whitelist: true, transform: true }))
  inbound(@Body() payload: TwilioWebhookDto, @Res() res: Response): void {
    // Disparamos el procesamiento sin await: el .catch evita unhandled rejection;
    // el propio servicio ya captura todo internamente y responde por WhatsApp.
    void this.service.handleInbound(payload).catch(() => undefined);

    // ACK inmediato a Twilio (TwiML vacío = "no responder en línea").
    res
      .type('text/xml')
      .send('<?xml version="1.0" encoding="UTF-8"?><Response></Response>');
  }
}
