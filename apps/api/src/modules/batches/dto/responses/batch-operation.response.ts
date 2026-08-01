import { ApiProperty } from '@nestjs/swagger';
import { BatchType } from '@prisma/client';

/**
 * Respuestas de operaciones de movimiento y faenas masivas de lotes.
 * Cada clase modela el objeto literal que devuelve el service correspondiente.
 * Documenta /api/docs; NO altera el runtime.
 */

// ─── Transferencia ────────────────────────────────────────────────────────────

export class TransferResultDto {
  @ApiProperty({ description: 'Número de animales transferidos' })
  transferred!: number;

  @ApiProperty({ format: 'uuid', description: 'ID lote origen' })
  from!: string;

  @ApiProperty({ format: 'uuid', description: 'ID lote destino' })
  to!: string;
}

// ─── Baja / retiro ────────────────────────────────────────────────────────────

export class RemoveResultDto {
  @ApiProperty({ description: 'Número de animales retirados' })
  removed!: number;

  @ApiProperty({ description: 'Animales que regresaron a su lote anterior (cuarentena liberada)' })
  returnedToPrevious!: number;
}

// ─── División ─────────────────────────────────────────────────────────────────

export class SplitResultDto {
  @ApiProperty({ format: 'uuid', description: 'ID del nuevo lote creado' })
  newBatchId!: string;

  @ApiProperty({ description: 'Número de animales movidos al nuevo lote' })
  moved!: number;
}

// ─── Fusión ───────────────────────────────────────────────────────────────────

export class MergeResultDto {
  @ApiProperty({ format: 'uuid', description: 'ID del lote destino que recibió todos los animales' })
  targetBatchId!: string;

  @ApiProperty({ description: 'Total de animales fusionados en el lote destino' })
  merged!: number;
}

// ─── Pesaje grupal ────────────────────────────────────────────────────────────

export class WeighingResultDto {
  @ApiProperty({ description: 'Número de animales pesados' })
  weighed!: number;

  @ApiProperty({ type: Number, description: 'Peso promedio del grupo (kg)' })
  avgWeightKg!: number;

  @ApiProperty({ type: Number, description: 'Peso mínimo (kg)' })
  minKg!: number;

  @ApiProperty({ type: Number, description: 'Peso máximo (kg)' })
  maxKg!: number;

  @ApiProperty({ type: Number, description: 'Coeficiente de variación de uniformidad (%)' })
  uniformityCv!: number;
}

// ─── Vacunación masiva ────────────────────────────────────────────────────────

export class VaccinationHealthResultDto {
  @ApiProperty({ description: 'Número de eventos de salud registrados' })
  registered!: number;

  @ApiProperty({ isArray: true, type: Object, description: 'Eventos AnimalEvent creados (payload Prisma)' })
  events!: Record<string, any>[];
}

export class VaccinationResultDto {
  @ApiProperty({ description: 'Número de animales vacunados' })
  vaccinated!: number;

  @ApiProperty({ type: VaccinationHealthResultDto })
  health!: VaccinationHealthResultDto;
}

// ─── Cambio de estado ─────────────────────────────────────────────────────────

export class StatusChangeResultDto {
  @ApiProperty({ description: 'Número de animales actualizados' })
  updated!: number;
}

// ─── Cambio de potrero ────────────────────────────────────────────────────────

export class MovePaddockResultDto {
  @ApiProperty({ format: 'uuid' })
  batchId!: string;

  @ApiProperty({ format: 'uuid' })
  paddockId!: string;
}

// ─── Dashboard de finca ───────────────────────────────────────────────────────

export class BatchDashboardItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  code!: string;

  @ApiProperty({ required: false, nullable: true })
  name?: string | null;

  @ApiProperty({ enum: BatchType })
  batchType!: BatchType;

  @ApiProperty()
  headCount!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Peso promedio (kg)' })
  avgWeightKg?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Peso objetivo (kg)' })
  targetWeightKg?: number | null;
}
