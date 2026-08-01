import { ApiProperty } from '@nestjs/swagger';
import { PaddockStatus } from '@prisma/client';

/**
 * Forma de respuesta (contrato Swagger) de un potrero. Espeja los campos
 * escalares del modelo Prisma `Paddock`. Documenta /api/docs; NO altera el
 * runtime (los endpoints devuelven la entidad Prisma directamente).
 */
export class PaddockResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Superficie en hectáreas (decimal)' })
  hectares?: number | null;

  @ApiProperty({ required: false, nullable: true })
  mainForage?: string | null;

  @ApiProperty({ enum: PaddockStatus })
  status!: PaddockStatus;

  @ApiProperty({ required: false, nullable: true, type: Object, description: 'Polígono GeoJSON del potrero' })
  geometry?: Record<string, any> | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Área calculada en hectáreas (GeoJSON)' })
  areaHa?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  centroidLat?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  centroidLng?: number | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}
