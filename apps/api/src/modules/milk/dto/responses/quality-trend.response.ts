import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta del endpoint GET /milk/farms/:farmId/quality/trend.
 * Un punto de tendencia de calidad del tanque por fecha de lectura.
 */
export class QualityTrendPointDto {
  @ApiProperty({ description: 'Fecha de la lectura (YYYY-MM-DD)' })
  date!: string;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Grasa (%)' })
  fatPct?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Proteína (%)' })
  proteinPct?: number | null;

  @ApiProperty({ required: false, nullable: true, description: 'RCS (miles cél/mL)' })
  sccThousands?: number | null;

  @ApiProperty({ required: false, nullable: true, description: 'CBT (miles UFC/mL)' })
  cbtThousands?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Temperatura °C' })
  temperatureC?: number | null;

  @ApiProperty({ type: Number, description: 'Volumen en litros' })
  volumeLiters!: number;
}
