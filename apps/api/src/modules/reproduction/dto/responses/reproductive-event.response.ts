import { ApiProperty } from '@nestjs/swagger';
import { AnimalEventType, EventSource } from '@prisma/client';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta (contrato Swagger) de un evento de animal (`AnimalEvent`).
 * Espeja los campos escalares del modelo Prisma. Documenta /api/docs; NO altera
 * el runtime (los endpoints devuelven la entidad Prisma directamente).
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

  @ApiProperty({
    type: Object,
    description:
      'Payload tipado del evento: { eventSubtype, sireReference?, technician?, pregnancyConfirmed?, diagnosisMethod?, birthType?, calves? }',
  })
  data!: Record<string, any>;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  createdById?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ required: false, nullable: true })
  sequence?: number | null;

  @ApiProperty({ type: Number, description: 'Posición global en el event store (bigint serializado como number)' })
  globalPosition!: number;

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

/** Sobre paginado `{ data, meta }` del historial reproductivo de un animal. */
export class PaginatedReproductiveEventResponseDto {
  @ApiProperty({ type: () => AnimalEventResponseDto, isArray: true })
  data!: AnimalEventResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}

/**
 * KPIs reproductivos calculados para el hato de una finca.
 */
export class ReproductiveKpisResponseDto {
  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Intervalo entre partos promedio (días)' })
  iepDays?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Días abiertos promedio' })
  openDays?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: Number,
    description: 'Tasa de preñez al primer servicio (%)',
  })
  pregnancyRateFirstService?: number | null;

  @ApiProperty({
    required: false,
    nullable: true,
    type: Number,
    description: 'Eficiencia reproductiva: (365 / IEP) × 100',
  })
  reproductiveEfficiency?: number | null;

  @ApiProperty({ description: 'Hembras activas analizadas en el cálculo' })
  animalsAnalyzed!: number;
}
