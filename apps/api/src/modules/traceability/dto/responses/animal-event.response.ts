import { ApiProperty } from '@nestjs/swagger';
import { AnimalEventType, EventSource } from '@agrotech/shared';

/**
 * Forma de respuesta (contrato Swagger) de un evento animal almacenado en el
 * log append-only. Espeja los campos escalares del modelo Prisma `AnimalEvent`.
 * NO altera el runtime; los endpoints devuelven la entidad Prisma directamente.
 */
export class AnimalEventResponseDto {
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

  @ApiProperty({ type: Object, description: 'Payload tipado del evento' })
  data!: Record<string, any>;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  createdById?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ required: false, nullable: true })
  sequence?: number | null;

  @ApiProperty({ enum: EventSource })
  source!: EventSource;

  @ApiProperty({ required: false, nullable: true })
  deviceId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  correlationId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  causationId?: string | null;

  @ApiProperty({ required: false, nullable: true })
  ipAddress?: string | null;

  @ApiProperty({ required: false, nullable: true })
  idempotencyKey?: string | null;

  @ApiProperty({ required: false, nullable: true })
  prevHash?: string | null;

  @ApiProperty({ required: false, nullable: true })
  hash?: string | null;
}
