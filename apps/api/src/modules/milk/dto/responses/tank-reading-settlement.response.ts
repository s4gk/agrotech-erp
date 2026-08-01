import { ApiProperty } from '@nestjs/swagger';
import { BulkTankReadingResponseDto } from './by-tank.response';

/**
 * Sub-DTO: ajuste individual de la liquidación de calidad (bonificación o penalización).
 */
export class QualityAdjustmentDto {
  @ApiProperty({ description: 'Descripción del factor (ej. "Grasa 3.8%")' })
  factor!: string;

  @ApiProperty({ type: Number, description: 'Ajuste $/litro (negativo = penaliza)' })
  perLiter!: number;
}

/**
 * Sub-DTO: resultado de la liquidación de calidad.
 */
export class QualitySettlementDto {
  @ApiProperty({ type: Number, description: 'Precio base $/litro' })
  basePrice!: number;

  @ApiProperty({ type: () => QualityAdjustmentDto, isArray: true })
  adjustments!: QualityAdjustmentDto[];

  @ApiProperty({ type: Number, description: 'Precio final $/litro' })
  finalPricePerLiter!: number;

  @ApiProperty({ type: Number, description: 'Valor total a pagar' })
  totalAmount!: number;

  @ApiProperty({ description: 'Indica si hay al menos una penalización activa' })
  penalized!: boolean;
}

/**
 * Forma de respuesta del endpoint POST /milk/quality/tank.
 * Incluye la lectura de tanque persistida y la liquidación de calidad calculada.
 */
export class TankReadingResponseDto {
  @ApiProperty({ type: () => BulkTankReadingResponseDto })
  reading!: BulkTankReadingResponseDto;

  @ApiProperty({ type: () => QualitySettlementDto })
  settlement!: QualitySettlementDto;
}
