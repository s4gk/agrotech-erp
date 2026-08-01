import { ApiProperty } from '@nestjs/swagger';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta (contrato Swagger) del registro de un pesaje más GMD
 * calculado, devuelto por `POST /weights`. Refleja la forma exacta que retorna
 * `WeightsService.registerWeight`: `{ event, gmd, previousWeight }`.
 */
export class WeightEventPayloadDto {
  @ApiProperty({ type: Number, description: 'Peso registrado (kg)' })
  weightKg!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Puntuación de condición corporal' })
  bodyConditionScore?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Ganancia media diaria calculada (kg/día)' })
  gmd?: number | null;
}

export class WeightRegisterResponseDto {
  @ApiProperty({ description: 'Evento AnimalEvent creado por el pesaje', type: Object })
  event!: Record<string, any>;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'GMD calculado (kg/día); null si no hay pesaje previo' })
  gmd?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Peso del pesaje anterior (kg); null si es el primero' })
  previousWeight?: number | null;
}

/**
 * Elemento del historial de pesajes de un animal. Refleja la forma exacta que
 * retorna `WeightsService.getWeightHistory`: `{ id, date, weightKg, gmd, bodyConditionScore? }`.
 */
export class WeightHistoryItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date-time' })
  date!: Date;

  @ApiProperty({ type: Number, description: 'Peso registrado (kg)' })
  weightKg!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'GMD calculado (kg/día)' })
  gmd?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Puntuación de condición corporal' })
  bodyConditionScore?: number | null;
}

/** Sobre paginado `{ data, meta }` del historial de pesajes de un animal. */
export class PaginatedWeightHistoryResponseDto {
  @ApiProperty({ type: () => WeightHistoryItemResponseDto, isArray: true })
  data!: WeightHistoryItemResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}

/**
 * Resumen de GMD promedio del hato para una finca, devuelto por
 * `GET /weights/farms/:farmId/gmd-summary`.
 */
export class HerdGmdSummaryResponseDto {
  @ApiProperty({ required: false, nullable: true, type: Number, description: 'GMD promedio del hato (kg/día); null si sin datos' })
  averageGmd?: number | null;

  @ApiProperty({ description: 'Animales con GMD registrado considerados en el cálculo' })
  count!: number;
}
