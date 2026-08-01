import { IsOptional, IsString } from 'class-validator';

/**
 * Payload del webhook de mensajes entrantes de Twilio WhatsApp.
 *
 * Twilio envía `application/x-www-form-urlencoded` con claves en PascalCase.
 * Sólo declaramos los campos que usamos; el resto se descarta por el
 * ValidationPipe global (whitelist: true). Por eso NO activamos
 * `forbidNonWhitelisted` aquí: Twilio manda decenas de campos extra y no
 * queremos rechazar el webhook por ellos.
 *
 * Nota: la validación de autenticidad NO la hace este DTO sino el
 * TwilioSignatureGuard (firma HMAC). El DTO sólo da forma a los datos.
 */
export class TwilioWebhookDto {
  /** SID único del mensaje entrante. Sirve como clave de idempotencia. */
  @IsString()
  MessageSid!: string;

  /** Remitente, p.ej. "whatsapp:+573001234567". */
  @IsString()
  From!: string;

  /** Destinatario (nuestro número WhatsApp Business). */
  @IsOptional()
  @IsString()
  To?: string;

  /** Texto del mensaje (vacío cuando es sólo audio). */
  @IsOptional()
  @IsString()
  Body?: string;

  /** Cantidad de adjuntos multimedia (Twilio la manda como string). */
  @IsOptional()
  @IsString()
  NumMedia?: string;

  /** URL del primer adjunto (la nota de voz). Requiere auth Basic de Twilio. */
  @IsOptional()
  @IsString()
  MediaUrl0?: string;

  /** Content-Type del primer adjunto, p.ej. "audio/ogg". */
  @IsOptional()
  @IsString()
  MediaContentType0?: string;

  /** Nombre de perfil de WhatsApp del remitente (informativo). */
  @IsOptional()
  @IsString()
  ProfileName?: string;
}
