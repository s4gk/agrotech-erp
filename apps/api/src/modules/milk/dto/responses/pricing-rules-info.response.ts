import { ApiProperty } from '@nestjs/swagger';
import { QualityRuleSetDto } from './quality-preview.response';

/**
 * Forma de respuesta de GET /milk/pricing-rules y PUT /milk/pricing-rules.
 * Indica si la organización usa reglas propias o las por defecto, y las reglas activas.
 */
export class PricingRulesInfoResponseDto {
  @ApiProperty({ description: 'true si la organización ha configurado reglas propias' })
  custom!: boolean;

  @ApiProperty({ type: () => QualityRuleSetDto })
  rules!: QualityRuleSetDto;
}
