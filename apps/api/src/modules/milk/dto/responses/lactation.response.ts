import { ApiProperty } from '@nestjs/swagger';
import { LactationStatus } from '@agrotech/shared';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta (contrato Swagger) de una lactancia bovina. Espeja los
 * campos escalares del modelo Prisma `Lactation`.
 */
export class LactationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty({ description: 'Número de lactancia del animal (1, 2, 3…)' })
  lactationNumber!: number;

  @ApiProperty({ format: 'date-time' })
  calvingDate!: Date;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  calvingEventId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  dryOffDate?: Date | null;

  @ApiProperty({ enum: LactationStatus })
  status!: LactationStatus;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Litros en pico' })
  peakLiters?: number | null;

  @ApiProperty({ required: false, nullable: true, description: 'DIM en pico' })
  peakDim?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Total litros acumulados' })
  totalLiters?: number | null;

  @ApiProperty({ required: false, nullable: true, description: 'Días en ordeño' })
  daysInMilk?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Persistencia (%)' })
  persistencyPct?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Índice de persistencia de Wood (S)' })
  woodPersistencyIndex?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Proyección 305 días (litros)' })
  proj305Liters?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Parámetro a de Wood' })
  woodA?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Parámetro b de Wood' })
  woodB?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Parámetro c de Wood' })
  woodC?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'R² del ajuste Wood' })
  woodR2?: number | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  metricsUpdatedAt?: Date | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/** Sobre paginado para el listado de lactancias de una vaca. */
export class PaginatedLactationResponseDto {
  @ApiProperty({ type: () => LactationResponseDto, isArray: true })
  data!: LactationResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
