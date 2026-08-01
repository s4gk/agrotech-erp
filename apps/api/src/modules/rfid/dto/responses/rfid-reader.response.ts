import { ApiProperty } from '@nestjs/swagger';
import { RfidCaptureMethod, RfidMountType, RfidReaderStatus, RfidVendor } from '@agrotech/shared';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Sub-DTO de la ubicación anidada en el lector cuando `listReaders`
 * usa `include: { location: { select: { name, purpose, farmId } } }`.
 */
export class RfidReaderLocationEmbedDto {
  @ApiProperty()
  name!: string;

  @ApiProperty({ required: false, nullable: true })
  purpose?: string | null;

  @ApiProperty({ format: 'uuid', required: false, nullable: true })
  farmId?: string | null;
}

/**
 * Forma de respuesta (contrato Swagger) de un lector RFID. Espeja los campos
 * escalares del modelo Prisma `RfidReader`. Incluye el sub-DTO de ubicación
 * que devuelve `listReaders` mediante `include: { location: { select: … } }`.
 */
export class RfidReaderResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: RfidVendor })
  vendor!: RfidVendor;

  @ApiProperty({ enum: RfidCaptureMethod })
  captureMethod!: RfidCaptureMethod;

  @ApiProperty({ enum: RfidMountType })
  mountType!: RfidMountType;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  locationId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  groupId?: string | null;

  @ApiProperty({ required: false, nullable: true })
  serialNumber?: string | null;

  @ApiProperty({ required: false, nullable: true })
  firmware?: string | null;

  @ApiProperty({ required: false, nullable: true })
  connectionRef?: string | null;

  @ApiProperty({ required: false, nullable: true, type: Object, description: 'Configuración específica del fabricante (JSON)' })
  vendorConfig?: Record<string, any> | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid', description: 'Báscula vinculada' })
  scaleId?: string | null;

  @ApiProperty({ description: 'Ventana de antirrebote en segundos (default 5)' })
  debounceSeconds!: number;

  @ApiProperty({ enum: RfidReaderStatus })
  status!: RfidReaderStatus;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  lastHeartbeatAt?: Date | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  /** Sub-objeto de ubicación incluido por `listReaders`. */
  @ApiProperty({ type: () => RfidReaderLocationEmbedDto, required: false, nullable: true })
  location?: RfidReaderLocationEmbedDto | null;
}

/** Sobre paginado para el listado de lectores RFID. */
export class PaginatedRfidReaderResponseDto {
  @ApiProperty({ type: () => RfidReaderResponseDto, isArray: true })
  data!: RfidReaderResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
