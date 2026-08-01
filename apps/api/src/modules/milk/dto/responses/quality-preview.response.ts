import { ApiProperty } from '@nestjs/swagger';
import { QualitySettlementDto } from './tank-reading-settlement.response';

/**
 * Sub-DTO: tier de ajuste de calidad dentro de un grupo de reglas (RCS / CBT).
 */
export class QualityTierDto {
  @ApiProperty({ type: Number, description: 'Umbral superior (miles)' })
  maxThousands!: number;

  @ApiProperty({ type: Number, description: 'Ajuste $/litro' })
  adjustPerLiter!: number;
}

/**
 * Sub-DTO: reglas de bonificación/penalización para grasa o proteína.
 */
export class ComponentRuleDto {
  @ApiProperty({ type: Number })
  referencePct!: number;

  @ApiProperty({ type: Number })
  bonusPerTenth!: number;

  @ApiProperty({ type: Number })
  penaltyPerTenth!: number;
}

/**
 * Sub-DTO: reglas de temperatura en cadena de frío.
 */
export class TemperatureRuleDto {
  @ApiProperty({ type: Number })
  maxC!: number;

  @ApiProperty({ type: Number })
  penaltyPerLiter!: number;
}

/**
 * Sub-DTO: reglas de punto crioscópico (detección de aguado).
 */
export class FreezingPointRuleDto {
  @ApiProperty({ type: Number })
  thresholdC!: number;

  @ApiProperty({ type: Number })
  penaltyPerLiter!: number;
}

/**
 * Sub-DTO: conjunto completo de reglas de liquidación de calidad (QualityRuleSet).
 */
export class QualityRuleSetDto {
  @ApiProperty({ type: Number, description: 'Precio base $/litro' })
  basePricePerLiter!: number;

  @ApiProperty({ type: () => ComponentRuleDto })
  fat!: ComponentRuleDto;

  @ApiProperty({ type: () => ComponentRuleDto })
  protein!: ComponentRuleDto;

  @ApiProperty({ type: Object, description: 'Tiers de ajuste por RCS ({ tiers: [...] })' })
  scc!: { tiers: QualityTierDto[] };

  @ApiProperty({ type: Object, description: 'Tiers de ajuste por CBT ({ tiers: [...] })' })
  cbt!: { tiers: QualityTierDto[] };

  @ApiProperty({ type: () => TemperatureRuleDto })
  temperature!: TemperatureRuleDto;

  @ApiProperty({ type: () => FreezingPointRuleDto })
  freezingPoint!: FreezingPointRuleDto;
}

/**
 * Forma de respuesta del endpoint POST /milk/quality/settle (simulador sin persistir).
 * Devuelve las reglas activas de la organización y la liquidación simulada.
 */
export class QualityPreviewResponseDto {
  @ApiProperty({ type: () => QualityRuleSetDto })
  rules!: QualityRuleSetDto;

  @ApiProperty({ type: () => QualitySettlementDto })
  settlement!: QualitySettlementDto;
}
