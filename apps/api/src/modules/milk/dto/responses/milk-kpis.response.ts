import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta del endpoint GET /milk/farms/:farmId/kpis.
 * KPIs lecheros de una finca en la ventana de los últimos 30 días.
 */
export class MilkKpisResponseDto {
  @ApiProperty({ description: 'Ventana en días' })
  windowDays!: number;

  @ApiProperty({ type: Number, description: 'Total litros en la ventana' })
  windowLiters!: number;

  @ApiProperty({ type: Number, description: 'Promedio diario de litros' })
  avgDailyLiters!: number;

  @ApiProperty({ type: Number, description: 'Promedio de litros por vaca (último día con datos)' })
  avgPerCow!: number;

  @ApiProperty({ description: 'Número de vacas en lactancia activa' })
  lactating!: number;

  @ApiProperty({ description: 'Número de vacas secas' })
  dry!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Grasa (%) — última lectura de tanque' })
  fatPct?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Proteína (%) — última lectura de tanque' })
  proteinPct?: number | null;

  @ApiProperty({ required: false, nullable: true, description: 'RCS (miles cél/mL) — última lectura de tanque' })
  sccThousands?: number | null;

  @ApiProperty({ description: 'Fecha de cálculo (ISO 8601)' })
  updatedAt!: string;
}
