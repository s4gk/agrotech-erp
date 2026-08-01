import { ApiProperty } from '@nestjs/swagger';
import { RfidTagClass, RfidTagStatus, RfidTagType } from '@agrotech/shared';

/**
 * Forma de respuesta (contrato Swagger) de un tag RFID. Espeja los campos
 * escalares del modelo Prisma `RfidTag`. Documenta /api/docs; NO altera el
 * runtime (los endpoints devuelven la entidad Prisma directamente).
 */
export class RfidTagResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ description: 'Código EPC del tag' })
  epc!: string;

  @ApiProperty({ required: false, nullable: true })
  rawValue?: string | null;

  @ApiProperty({ enum: RfidTagClass })
  tagClass!: RfidTagClass;

  @ApiProperty({ enum: RfidTagType })
  tagType!: RfidTagType;

  @ApiProperty({ required: false, nullable: true, description: 'Protocolo (ej. ISO_11784_85_FDXB)' })
  protocol?: string | null;

  @ApiProperty({ required: false, nullable: true, description: 'Código de país ISO 3166' })
  countryCode?: string | null;

  @ApiProperty({ required: false, nullable: true })
  manufacturer?: string | null;

  @ApiProperty({ enum: RfidTagStatus })
  status!: RfidTagStatus;

  @ApiProperty({ required: false, nullable: true, description: 'Porcentaje de batería (tags activos)' })
  batteryPct?: number | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  lastSeenAt?: Date | null;

  @ApiProperty({ required: false, nullable: true, type: Object, description: 'Metadatos adicionales (JSON)' })
  metadata?: Record<string, any> | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}
