import { ApiProperty } from '@nestjs/swagger';
import { RfidLocationPurpose } from '@agrotech/shared';

/**
 * Forma de respuesta (contrato Swagger) de una ubicación de lector RFID.
 * Espeja los campos escalares del modelo Prisma `RfidReaderLocation`.
 */
export class RfidReaderLocationResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: RfidLocationPurpose })
  purpose!: RfidLocationPurpose;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  paddockId?: string | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Latitud (decimal 10,7)' })
  latitude?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Longitud (decimal 10,7)' })
  longitude?: number | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}
