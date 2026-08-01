import { ApiProperty } from '@nestjs/swagger';
import {
  AnimalSex,
  FemaleAnimalStatus,
  MaleAnimalStatus,
  AnimalEventType,
  EventSource,
} from '@prisma/client';

/**
 * Referencia compacta a un animal padre/madre incluida en detalle y listado.
 */
export class AnimalParentRefDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ required: false, nullable: true })
  name?: string | null;

  @ApiProperty({ required: false, nullable: true })
  officialTag?: string | null;

  @ApiProperty({ required: false, nullable: true })
  breed?: string | null;
}

/**
 * Forma de respuesta de una foto de animal.
 */
export class AnimalPhotoResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty()
  url!: string;

  @ApiProperty()
  isPrimary!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}

/**
 * Forma de respuesta de un evento del historial clínico/reproductivo del animal.
 * Espeja el modelo Prisma `AnimalEvent` (append-only event store).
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

  @ApiProperty({ type: Number })
  schemaVersion!: number;

  @ApiProperty({ format: 'date-time' })
  eventDate!: Date;

  @ApiProperty({ type: Object, description: 'Payload tipado del evento (JSON)' })
  data!: Record<string, any>;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  createdById?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ required: false, nullable: true, type: Number })
  sequence?: number | null;

  @ApiProperty({ description: 'Posición global en el event store (BigInt serializado como string)' })
  globalPosition!: string;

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

/**
 * Forma de respuesta (contrato Swagger) de un animal. Espeja los campos
 * escalares del modelo Prisma `Animal`. Las relaciones `sire`, `dam`, `photos`
 * y `events` solo aparecen cuando los endpoints correspondientes las incluyen
 * (findOne incluye todas; findAll incluye sire/dam en refs compactas).
 * Documenta /api/docs; NO altera el runtime.
 */
export class AnimalResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty({ required: false, nullable: true })
  officialTag?: string | null;

  @ApiProperty({ required: false, nullable: true })
  privateTag?: string | null;

  @ApiProperty({ required: false, nullable: true })
  name?: string | null;

  @ApiProperty({ required: false, nullable: true })
  breed?: string | null;

  @ApiProperty({ enum: AnimalSex })
  sex!: AnimalSex;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  birthDate?: Date | null;

  @ApiProperty({ required: false, nullable: true })
  color?: string | null;

  @ApiProperty({ required: false, nullable: true })
  marks?: string | null;

  @ApiProperty({ required: false, nullable: true })
  brandMark?: string | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Peso actual kg (decimal)' })
  currentWeightKg?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Ganancia diaria de peso kg (decimal)' })
  dailyWeightGainKg?: number | null;

  @ApiProperty({ required: false, nullable: true, enum: FemaleAnimalStatus })
  femaleStatus?: FemaleAnimalStatus | null;

  @ApiProperty({ required: false, nullable: true, enum: MaleAnimalStatus })
  maleStatus?: MaleAnimalStatus | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  sireId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  damId?: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  milkWithholdUntil?: Date | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  meatWithholdUntil?: Date | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  // ── relaciones opcionales (presentes según endpoint) ──

  @ApiProperty({ type: () => AnimalParentRefDto, required: false, nullable: true })
  sire?: AnimalParentRefDto | null;

  @ApiProperty({ type: () => AnimalParentRefDto, required: false, nullable: true })
  dam?: AnimalParentRefDto | null;

  @ApiProperty({ type: () => [AnimalPhotoResponseDto], required: false })
  photos?: AnimalPhotoResponseDto[];

  @ApiProperty({ type: () => [AnimalEventResponseDto], required: false, description: 'Historial de eventos (hasta 50, orden desc)' })
  events?: AnimalEventResponseDto[];
}

/**
 * Metadatos de paginación devueltos por `findAll`.
 */
export class AnimalPaginationMetaDto {
  @ApiProperty({ type: Number })
  total!: number;

  @ApiProperty({ type: Number })
  page!: number;

  @ApiProperty({ type: Number })
  limit!: number;

  @ApiProperty({ type: Number })
  totalPages!: number;

  @ApiProperty()
  hasNextPage!: boolean;

  @ApiProperty()
  hasPreviousPage!: boolean;
}

/**
 * Forma de respuesta paginada del listado de animales.
 */
export class AnimalListResponseDto {
  @ApiProperty({ type: () => [AnimalResponseDto] })
  data!: AnimalResponseDto[];

  @ApiProperty({ type: () => AnimalPaginationMetaDto })
  meta!: AnimalPaginationMetaDto;
}
