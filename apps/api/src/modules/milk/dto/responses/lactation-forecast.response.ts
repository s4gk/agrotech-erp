import { ApiProperty } from '@nestjs/swagger';
import { DailyPointDto } from './lactation-curve.response';

/**
 * Forma de respuesta del endpoint GET /milk/lactations/:id/forecast.
 * Predicción de producción futura usando el modelo de Wood o datos insuficientes.
 */
export class LactationForecastResponseDto {
  @ApiProperty({ description: 'Método de predicción: "wood", "wood_low_confidence" o "insufficient_data"' })
  method!: string;

  @ApiProperty({ description: 'DIM actual del animal' })
  currentDim!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'R² del ajuste Wood (presente cuando hay datos)' })
  r2?: number | null;

  @ApiProperty({ type: () => DailyPointDto, isArray: true, description: 'Puntos de predicción (dim, litros)' })
  prediction!: DailyPointDto[];
}
