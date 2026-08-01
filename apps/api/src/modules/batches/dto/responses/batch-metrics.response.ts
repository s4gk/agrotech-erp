import { ApiProperty } from '@nestjs/swagger';
import { BatchType } from '@prisma/client';

/**
 * Respuesta de indicadores grupales de un lote. La forma exacta depende del
 * `batchType`; los bloques opcionales (fattening / reproductive / milking /
 * sanitary / quarantine) sólo aparecen cuando corresponden. Documenta /api/docs;
 * NO altera el runtime.
 */

// ─── Resumen de identidad embebido ───────────────────────────────────────────

export class BatchRefDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty({ enum: BatchType })
  batchType!: BatchType;
}

// ─── Métricas comunes (todos los tipos) ──────────────────────────────────────

export class BatchCommonMetricsDto {
  @ApiProperty()
  headCount!: number;

  @ApiProperty({ required: false, nullable: true, type: Number })
  avgWeightKg?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Coeficiente de variación de uniformidad (%)' })
  uniformityCv?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'GMD promedio (kg/día)' })
  avgGmd?: number | null;

  @ApiProperty({ description: 'Animales con retiro activo de leche o carne' })
  withholdActive!: number;

  @ApiProperty({ description: 'Días transcurridos desde la creación del lote' })
  batchAgeDays!: number;
}

// ─── Bloque FATTENING ─────────────────────────────────────────────────────────

export class FatteningMetricsDto {
  @ApiProperty({ required: false, nullable: true, type: Number })
  targetWeightKg?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  avgWeightKg?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  avgGmd?: number | null;

  @ApiProperty({ required: false, nullable: true })
  projectedFinishDays?: number | null;

  @ApiProperty({ required: false, nullable: true, description: 'Fecha estimada de término (YYYY-MM-DD)' })
  projectedFinishDate?: string | null;

  @ApiProperty()
  readyForSale!: boolean;
}

// ─── Bloque REPRODUCTIVE ──────────────────────────────────────────────────────

export class ServiceWindowDto {
  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  start?: Date | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  end?: Date | null;
}

export class ReproductiveMetricsDto {
  @ApiProperty()
  females!: number;

  @ApiProperty()
  pregnant!: number;

  @ApiProperty()
  served!: number;

  @ApiProperty()
  empty!: number;

  @ApiProperty({ type: Number, description: 'Tasa de preñez (%)' })
  pregnancyRatePct!: number;

  @ApiProperty({ type: ServiceWindowDto })
  serviceWindow!: ServiceWindowDto;
}

// ─── Bloque MILKING ───────────────────────────────────────────────────────────

export class MilkingMetricsDto {
  @ApiProperty({ description: 'Animales en lactancia activa' })
  lactating!: number;

  @ApiProperty({ description: 'Animales en período seco' })
  dry!: number;

  @ApiProperty({ description: 'Días en leche promedio (DIM)' })
  avgDim!: number;
}

// ─── Bloque SANITARY ──────────────────────────────────────────────────────────

export class SanitaryMetricsDto {
  @ApiProperty({ required: false, nullable: true })
  protocol?: string | null;

  @ApiProperty()
  underTreatment!: number;

  @ApiProperty()
  underWithhold!: number;

  @ApiProperty()
  daysInProtocol!: number;
}

// ─── Bloque QUARANTINE ────────────────────────────────────────────────────────

export class QuarantineMetricsDto {
  @ApiProperty()
  minQuarantineDays!: number;

  @ApiProperty()
  daysElapsed!: number;

  @ApiProperty()
  daysRemaining!: number;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  releaseDate?: Date | null;

  @ApiProperty()
  releaseReady!: boolean;

  @ApiProperty()
  overdue!: boolean;
}

// ─── Respuesta raíz ──────────────────────────────────────────────────────────

export class BatchMetricsResponseDto {
  @ApiProperty({ type: BatchRefDto })
  batch!: BatchRefDto;

  @ApiProperty({ type: BatchCommonMetricsDto })
  common!: BatchCommonMetricsDto;

  @ApiProperty({ required: false, nullable: true, type: FatteningMetricsDto })
  fattening?: FatteningMetricsDto;

  @ApiProperty({ required: false, nullable: true, type: ReproductiveMetricsDto })
  reproductive?: ReproductiveMetricsDto;

  @ApiProperty({ required: false, nullable: true, type: MilkingMetricsDto })
  milking?: MilkingMetricsDto;

  @ApiProperty({ required: false, nullable: true, type: SanitaryMetricsDto })
  sanitary?: SanitaryMetricsDto;

  @ApiProperty({ required: false, nullable: true, type: QuarantineMetricsDto })
  quarantine?: QuarantineMetricsDto;
}
