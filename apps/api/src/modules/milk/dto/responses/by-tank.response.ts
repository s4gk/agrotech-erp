import { ApiProperty } from '@nestjs/swagger';
import { MilkingShift } from '@agrotech/shared';

/**
 * Sub-DTO: tanque resumido incluido en lecturas cuando se consulta por tanque.
 */
export class TankNameDto {
  @ApiProperty({ required: false, nullable: true })
  name?: string | null;
}

/**
 * Sub-DTO: lectura de tanque granel (BulkTankReading) con relación `tank` incluida.
 */
export class BulkTankReadingResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  tankId?: string | null;

  @ApiProperty({ format: 'date-time' })
  readingAt!: Date;

  @ApiProperty({ required: false, nullable: true, enum: MilkingShift })
  shift?: MilkingShift | null;

  @ApiProperty({ type: Number, description: 'Volumen en litros' })
  volumeLiters!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Temperatura °C' })
  temperatureC?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Grasa (%)' })
  fatPct?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Proteína (%)' })
  proteinPct?: number | null;

  @ApiProperty({ required: false, nullable: true, description: 'RCS (miles cél/mL)' })
  sccThousands?: number | null;

  @ApiProperty({ required: false, nullable: true, description: 'CBT (miles UFC/mL)' })
  cbtThousands?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Lactosa (%)' })
  lactosePct?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Sólidos totales (%)' })
  totalSolidsPct?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Punto crioscópico (°C)' })
  freezingPoint?: number | null;

  @ApiProperty({ required: false, nullable: true })
  source?: string | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  createdById?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ required: false, nullable: true, type: () => TankNameDto })
  tank?: TankNameDto | null;
}

/**
 * Forma de respuesta del endpoint GET /milk/farms/:farmId/tank.
 * Incluye el volumen total y el arreglo de lecturas de tanque con datos de calidad.
 */
export class ByTankResponseDto {
  @ApiProperty({ type: Number, description: 'Volumen total de todas las lecturas (litros)' })
  totalVolume!: number;

  @ApiProperty({ description: 'Número de lecturas' })
  count!: number;

  @ApiProperty({ type: () => BulkTankReadingResponseDto, isArray: true })
  readings!: BulkTankReadingResponseDto[];
}
