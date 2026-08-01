import { ApiProperty } from '@nestjs/swagger';

/**
 * Forma de respuesta (contrato Swagger) de una ocupación de potrero. Espeja
 * los campos escalares del modelo Prisma `PaddockOccupation`. Usada en los
 * endpoints startOccupation (POST) y endOccupation (PATCH).
 */
export class PaddockOccupationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  paddockId!: string;

  @ApiProperty({ format: 'date-time' })
  startDate!: Date;

  @ApiProperty()
  plannedDays!: number;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  actualEndDate?: Date | null;

  @ApiProperty({ required: false, nullable: true })
  headCount?: number | null;

  @ApiProperty({ required: false, nullable: true })
  batchLabel?: string | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}
