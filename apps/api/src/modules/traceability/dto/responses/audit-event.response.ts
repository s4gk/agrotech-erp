import { ApiProperty } from '@nestjs/swagger';
import { AnimalEventType, EventSource } from '@agrotech/shared';

/**
 * Forma de respuesta de un evento en la auditoría por actor.
 * Espeja únicamente los campos que selecciona `auditByActor` (subconjunto
 * de `AnimalEvent`): id, animalId, eventType, eventDate, createdAt, source,
 * ipAddress. NO contiene el payload completo (data).
 */
export class AuditEventResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty({ enum: AnimalEventType })
  eventType!: AnimalEventType;

  @ApiProperty({ format: 'date-time' })
  eventDate!: Date;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ enum: EventSource })
  source!: EventSource;

  @ApiProperty({ required: false, nullable: true })
  ipAddress?: string | null;
}
