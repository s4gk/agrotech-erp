import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta (contrato Swagger) de un registro de mensaje enviado.
 * Espeja los campos escalares del modelo Prisma `MessageLog`.
 * Documenta /api/docs; NO altera el runtime
 * (los endpoints devuelven la entidad Prisma directamente).
 */
export class MessageLogResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ description: 'Canal de envío: WHATSAPP | SMS' })
  channel!: string;

  @ApiProperty()
  toPhone!: string;

  @ApiProperty()
  body!: string;

  @ApiProperty({ description: 'Estado: STUB | SENT | FAILED' })
  status!: string;

  @ApiProperty({ required: false, nullable: true, description: 'SID del mensaje en Twilio' })
  providerSid?: string | null;

  @ApiProperty({ required: false, nullable: true, description: 'Mensaje de error si status=FAILED' })
  error?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}

/**
 * Forma de respuesta (contrato Swagger) del endpoint `GET /messaging/status`.
 * Refleja el objeto literal devuelto por `MessagingService.status()`.
 */
export class MessagingStatusResponseDto {
  @ApiProperty({ description: 'true si las credenciales Twilio están configuradas' })
  configured!: boolean;

  @ApiProperty({ required: false, nullable: true, description: 'Número WhatsApp remitente (E.164)' })
  whatsappFrom!: string | null;

  @ApiProperty({ required: false, nullable: true, description: 'Número SMS remitente (E.164)' })
  smsFrom!: string | null;
}
