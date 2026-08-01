import { ApiProperty } from '@nestjs/swagger';
import { LactationResponseDto } from './lactation.response';

/**
 * Sub-DTO: punto de la serie diaria (dim + litros) usado en curvas y pronósticos.
 */
export class DailyPointDto {
  @ApiProperty({ description: 'Días en leche (DIM)' })
  dim!: number;

  @ApiProperty({ type: Number, description: 'Litros' })
  liters!: number;
}

/**
 * Sub-DTO: parámetros del ajuste de la curva de Wood y su bondad de ajuste.
 */
export class WoodFitDto {
  @ApiProperty({ type: Number })
  a!: number;

  @ApiProperty({ type: Number })
  b!: number;

  @ApiProperty({ type: Number })
  c!: number;

  @ApiProperty({ type: Number, description: 'Coeficiente de determinación R²' })
  r2!: number;

  @ApiProperty({ description: 'Número de puntos usados en el ajuste' })
  n!: number;
}

/**
 * Sub-DTO: día y litros del pico estimado por la curva de Wood.
 */
export class WoodPeakDto {
  @ApiProperty()
  peakDim!: number;

  @ApiProperty({ type: Number })
  peakLiters!: number;
}

/**
 * Forma de respuesta del endpoint GET /milk/lactations/:id/curve.
 * Incluye la lactancia, puntos reales, curva ajustada de Wood, pico y proyección.
 */
export class LactationCurveResponseDto {
  @ApiProperty({ type: () => LactationResponseDto })
  lactation!: LactationResponseDto;

  @ApiProperty({ type: () => DailyPointDto, isArray: true, description: 'Puntos observados (dim, litros)' })
  points!: DailyPointDto[];

  @ApiProperty({ required: false, nullable: true, type: () => WoodFitDto, description: 'Parámetros del modelo de Wood; null si no hay suficientes datos' })
  wood?: WoodFitDto | null;

  @ApiProperty({ type: () => DailyPointDto, isArray: true, description: 'Curva suavizada de Wood (31 puntos cada 10 DIM)' })
  curve!: DailyPointDto[];

  @ApiProperty({ required: false, nullable: true, type: () => WoodPeakDto })
  peak?: WoodPeakDto | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Producción proyectada a 305 días' })
  projected305?: number | null;

  @ApiProperty({ description: 'Indica ajuste de baja confianza (R² < 0.5 o sin datos)' })
  lowConfidence!: boolean;
}
