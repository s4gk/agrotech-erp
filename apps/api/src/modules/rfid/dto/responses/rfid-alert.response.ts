import { ApiProperty } from '@nestjs/swagger';
import { RfidAlertSeverity, RfidAlertType } from '@agrotech/shared';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta (contrato Swagger) de una alerta RFID. Espeja los campos
 * escalares del modelo Prisma `RfidAlert`. Documenta /api/docs; NO altera el
 * runtime (los endpoints devuelven la entidad Prisma directamente).
 */
export class RfidAlertResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ enum: RfidAlertType })
  type!: RfidAlertType;

  @ApiProperty({ enum: RfidAlertSeverity })
  severity!: RfidAlertSeverity;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  readerId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  animalId?: string | null;

  @ApiProperty({ required: false, nullable: true, description: 'EPC del tag que generó la alerta' })
  epc?: string | null;

  @ApiProperty()
  message!: string;

  @ApiProperty({ required: false, nullable: true, description: 'Clave de deduplicación' })
  dedupeKey?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time', description: 'Fecha de resolución; null = abierta' })
  resolvedAt?: Date | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}

/** Sobre paginado para el listado de alertas RFID. */
export class PaginatedRfidAlertResponseDto {
  @ApiProperty({ type: () => RfidAlertResponseDto, isArray: true })
  data!: RfidAlertResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
