import { ApiProperty } from '@nestjs/swagger';

/**
 * Totales agregados de los potreros de una finca.
 */
export class PaddockTotalsDto {
  @ApiProperty()
  total!: number;

  @ApiProperty()
  available!: number;

  @ApiProperty()
  occupied!: number;

  @ApiProperty()
  resting!: number;

  @ApiProperty({ type: Number, description: 'Suma de hectáreas de todos los potreros activos' })
  hectares!: number;
}

/**
 * Potrero con sobrepastoreo detectado: lleva más días de los planeados
 * con animales dentro.
 */
export class OvergrazedPaddockDto {
  @ApiProperty({ format: 'uuid' })
  paddockId!: string;

  @ApiProperty()
  paddockName!: string;

  @ApiProperty({ description: 'Días transcurridos por encima de los días planeados' })
  daysOver!: number;

  @ApiProperty()
  plannedDays!: number;
}

/**
 * Forma de respuesta del endpoint GET farms/:farmId/paddocks/summary.
 * Agrega totales por estado y lista alertas de sobrepastoreo.
 */
export class PaddockSummaryResponseDto {
  @ApiProperty({ type: () => PaddockTotalsDto })
  totals!: PaddockTotalsDto;

  @ApiProperty({ type: () => OvergrazedPaddockDto, isArray: true })
  overgrazed!: OvergrazedPaddockDto[];
}
