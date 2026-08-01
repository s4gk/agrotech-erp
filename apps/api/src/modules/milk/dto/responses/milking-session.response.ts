import { ApiProperty } from '@nestjs/swagger';
import { MilkingShift, MilkingMethod, MilkingSessionStatus } from '@agrotech/shared';

/**
 * Forma de respuesta (contrato Swagger) de una sesión de ordeño. Espeja los
 * campos escalares del modelo Prisma `MilkingSession`.
 */
export class MilkingSessionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty({ format: 'date-time' })
  sessionDate!: Date;

  @ApiProperty({ enum: MilkingShift })
  shift!: MilkingShift;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  startedAt?: Date | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  endedAt?: Date | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  milkerId?: string | null;

  @ApiProperty({ enum: MilkingMethod })
  method!: MilkingMethod;

  @ApiProperty({ required: false, nullable: true })
  cowsMilked?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Total litros (decimal)' })
  totalLiters?: number | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ enum: MilkingSessionStatus })
  status!: MilkingSessionStatus;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  createdById?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}
