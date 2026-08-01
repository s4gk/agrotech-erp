import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta (contrato Swagger) de una prueba de calidad individual.
 * Espeja los campos escalares del modelo Prisma `MilkQualityTest`.
 */
export class MilkQualityTestResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  lactationId?: string | null;

  @ApiProperty({ format: 'date-time' })
  sampleDate!: Date;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Grasa (%)' })
  fatPct?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Proteína (%)' })
  proteinPct?: number | null;

  @ApiProperty({ required: false, nullable: true, description: 'RCS (miles cél/mL)' })
  sccThousands?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Lactosa (%)' })
  lactosePct?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Urea (mg/dL)' })
  ureaMgDl?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'FPCM (litros corregidos grasa/proteína)' })
  fpcm?: number | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}
