import { ApiProperty } from '@nestjs/swagger';
import { AnimalEventType, EventSource } from '@prisma/client';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Health (sanidad del hato).
 * Espeja los campos escalares de `AnimalEvent` (Prisma) para vacunaciones y
 * tratamientos, el resumen de retiro por animal, y el historial sanitario.
 * NO altera el runtime.
 */

// ─── Evento sanitario (AnimalEvent, campos escalares) ────────────────────────

export class HealthEventResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty()
  aggregateType!: string;

  @ApiProperty({ enum: AnimalEventType })
  eventType!: AnimalEventType;

  @ApiProperty()
  schemaVersion!: number;

  @ApiProperty({ format: 'date-time' })
  eventDate!: Date;

  @ApiProperty({ type: Object, description: 'Payload del evento (vacuna, dosis, retiros, etc.)' })
  data!: Record<string, any>;

  @ApiProperty({ required: false, nullable: true })
  notes!: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  createdById!: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ required: false, nullable: true })
  sequence!: number | null;

  @ApiProperty({ type: Number, description: 'Posición global en el event store' })
  globalPosition!: number;

  @ApiProperty({ enum: EventSource })
  source!: EventSource;

  @ApiProperty({ required: false, nullable: true })
  deviceId!: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  correlationId!: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  causationId!: string | null;

  @ApiProperty({ required: false, nullable: true })
  ipAddress!: string | null;

  @ApiProperty({ required: false, nullable: true })
  idempotencyKey!: string | null;

  @ApiProperty({ required: false, nullable: true })
  prevHash!: string | null;

  @ApiProperty({ required: false, nullable: true })
  hash!: string | null;
}

// ─── Resultado de registro de vacunación (masiva / individual) ────────────────

export class RegisterVaccinationResponseDto {
  @ApiProperty({ description: 'Número de eventos de vacunación creados' })
  registered!: number;

  @ApiProperty({ type: () => HealthEventResponseDto, isArray: true })
  events!: HealthEventResponseDto[];
}

// ─── Animal con período de retiro activo ─────────────────────────────────────

export class WithholdAlertResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ required: false, nullable: true })
  officialTag!: string | null;

  @ApiProperty({ required: false, nullable: true })
  privateTag!: string | null;

  @ApiProperty({ required: false, nullable: true })
  name!: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time', description: 'Retiro leche hasta' })
  milkWithholdUntil!: Date | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time', description: 'Retiro carne hasta' })
  meatWithholdUntil!: Date | null;
}
