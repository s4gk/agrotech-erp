import { ApiProperty } from '@nestjs/swagger';
import { RfidAssignmentEndReason } from '@agrotech/shared';
import { RfidTagResponseDto } from './rfid-tag.response';

/**
 * Forma de respuesta (contrato Swagger) de una asignación tag↔animal.
 * Espeja los campos escalares del modelo Prisma `RfidAssignment`.
 * Cuando el servicio usa `include: { tag: true }` se anida el sub-DTO del tag.
 */
export class RfidAssignmentResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  tagId!: string;

  @ApiProperty({ format: 'uuid' })
  animalId!: string;

  @ApiProperty({ format: 'date-time' })
  assignedAt!: Date;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  removedAt?: Date | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  assignedById?: string | null;

  @ApiProperty({ required: false, nullable: true, enum: RfidAssignmentEndReason })
  removedReason?: RfidAssignmentEndReason | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  replacedByTagId?: string | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  /** Presente cuando el servicio incluye la relación `tag`. */
  @ApiProperty({ type: () => RfidTagResponseDto, required: false })
  tag?: RfidTagResponseDto;
}
