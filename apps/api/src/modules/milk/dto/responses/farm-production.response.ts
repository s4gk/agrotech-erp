import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta para la producción diaria de una finca
 * (period=daily en GET /milk/farms/:farmId/production).
 */
export class FarmProductionDailyDto {
  @ApiProperty({ description: 'Fecha (YYYY-MM-DD)' })
  period!: string;

  @ApiProperty({ type: Number })
  totalLiters!: number;

  @ApiProperty()
  cowsMilked!: number;

  @ApiProperty()
  cowsDry!: number;

  @ApiProperty({ type: Number })
  avgPerCow!: number;
}

/**
 * Forma de respuesta para la producción mensual o anual de una finca
 * (period=monthly|annual en GET /milk/farms/:farmId/production).
 */
export class FarmProductionAggregatedDto {
  @ApiProperty({ description: 'Clave del período (YYYY-MM o YYYY)' })
  period!: string;

  @ApiProperty({ type: Number })
  totalLiters!: number;

  @ApiProperty({ type: Number, description: 'Promedio diario de litros en el período' })
  avgDailyLiters!: number;

  @ApiProperty({ type: Number, description: 'Promedio de litros por vaca en el período' })
  avgPerCow!: number;

  @ApiProperty({ description: 'Días con datos en el período' })
  days!: number;
}
