import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta (contrato Swagger) del modelo `MilkDailyByAnimal`.
 * Espeja los campos escalares de la vista desnormalizada de producción diaria por animal.
 */
export class MilkDailyByAnimalResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  lactationId?: string | null;

  @ApiProperty({ format: 'date-time' })
  day!: Date;

  @ApiProperty({ type: Number, description: 'Total litros del día' })
  totalLiters!: number;

  @ApiProperty({ description: 'Número de sesiones del día' })
  sessionsCount!: number;

  @ApiProperty({ required: false, nullable: true, description: 'Días en leche (DIM)' })
  dim?: number | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}

/**
 * Forma de respuesta (contrato Swagger) del modelo `MilkDailyByFarm`.
 * Espeja los campos escalares de la vista desnormalizada de producción diaria por finca.
 */
export class MilkDailyByFarmResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty({ format: 'date-time' })
  day!: Date;

  @ApiProperty({ type: Number, description: 'Total litros del día' })
  totalLiters!: number;

  @ApiProperty({ description: 'Vacas ordeñadas' })
  cowsMilked!: number;

  @ApiProperty({ description: 'Vacas secas' })
  cowsDry!: number;

  @ApiProperty({ type: Number, description: 'Promedio litros/vaca' })
  avgPerCow!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Litros de tanque' })
  tankLiters?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Grasa (%)' })
  fatPct?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Proteína (%)' })
  proteinPct?: number | null;

  @ApiProperty({ required: false, nullable: true, description: 'RCS (miles cél/mL)' })
  sccThousands?: number | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}
