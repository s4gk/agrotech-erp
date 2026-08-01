import { ApiProperty } from '@nestjs/swagger';
import { BatchType, BatchStatus } from '@prisma/client';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Subforma del potrero embebido en la respuesta de un lote (select name).
 */
export class BatchPaddockInfoDto {
  @ApiProperty()
  name!: string;
}

/**
 * Subforma del semental embebido en la respuesta de un lote
 * (select name, officialTag).
 */
export class BatchSireInfoDto {
  @ApiProperty({ required: false, nullable: true })
  name?: string | null;

  @ApiProperty({ required: false, nullable: true })
  officialTag?: string | null;
}

/**
 * Subforma del animal dentro de una membresía activa del lote.
 */
export class BatchMemberAnimalDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ required: false, nullable: true })
  name?: string | null;

  @ApiProperty({ required: false, nullable: true })
  officialTag?: string | null;

  @ApiProperty({ required: false, nullable: true })
  privateTag?: string | null;

  @ApiProperty()
  sex!: string;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Peso actual (kg)' })
  currentWeightKg?: number | null;
}

/**
 * Membresía activa de un animal en el lote (leftAt === null).
 * Incluye el animal resumido.
 */
export class BatchMembershipResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  batchId!: string;

  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty({ format: 'date-time' })
  joinedAt!: Date;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  leftAt?: Date | null;

  @ApiProperty({ required: false, nullable: true })
  joinReason?: string | null;

  @ApiProperty({ required: false, nullable: true })
  leaveReason?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  fromBatchId?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: BatchMemberAnimalDto })
  animal!: BatchMemberAnimalDto;
}

/**
 * Forma de respuesta (contrato Swagger) de un lote ganadero. Espeja los campos
 * escalares del modelo Prisma `AnimalBatch`. Documenta /api/docs; NO altera el
 * runtime (los endpoints devuelven la entidad Prisma directamente).
 *
 * Los endpoints findOne/create/intake incluyen paddock, sire y memberships;
 * update y close devuelven sólo escalares (sin relaciones).
 */
export class AnimalBatchResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty({ required: false, nullable: true })
  name?: string | null;

  @ApiProperty({ enum: BatchType })
  batchType!: BatchType;

  @ApiProperty({ enum: BatchStatus })
  status!: BatchStatus;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  paddockId?: string | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Peso objetivo (kg)' })
  targetWeightKg?: number | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time', description: 'Fecha objetivo' })
  targetDate?: Date | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  sireId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  serviceStart?: Date | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  serviceEnd?: Date | null;

  @ApiProperty({ required: false, nullable: true })
  minQuarantineDays?: number | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  releaseDate?: Date | null;

  @ApiProperty({ required: false, nullable: true })
  protocol?: string | null;

  @ApiProperty({ required: false, nullable: true, type: Object, description: 'Parámetros libres (JSON)' })
  params?: Record<string, any> | null;

  @ApiProperty()
  headCount!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Peso promedio del lote (kg)' })
  avgWeightKg?: number | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  createdById?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  // ── Relaciones opcionales (presentes en findOne/create/intake) ──

  @ApiProperty({ required: false, nullable: true, type: BatchPaddockInfoDto })
  paddock?: BatchPaddockInfoDto | null;

  @ApiProperty({ required: false, nullable: true, type: BatchSireInfoDto })
  sire?: BatchSireInfoDto | null;

  @ApiProperty({ required: false, isArray: true, type: BatchMembershipResponseDto })
  memberships?: BatchMembershipResponseDto[];
}

/** Sobre paginado para el listado de lotes ganaderos. */
export class PaginatedAnimalBatchResponseDto {
  @ApiProperty({ type: () => AnimalBatchResponseDto, isArray: true })
  data!: AnimalBatchResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
