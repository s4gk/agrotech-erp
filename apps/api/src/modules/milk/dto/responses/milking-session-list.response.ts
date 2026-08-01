import { ApiProperty } from '@nestjs/swagger';
import { MilkingShift, MilkingMethod, MilkingSessionStatus } from '@agrotech/shared';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Sub-DTO: nombre del ordeñador incluido en el listado de sesiones.
 */
export class SessionListMilkerDto {
  @ApiProperty({ required: false, nullable: true })
  fullName?: string | null;
}

/**
 * Sub-DTO: conteo de registros incluido en el listado de sesiones de ordeño
 * (campo `_count` de Prisma).
 */
export class SessionCountDto {
  @ApiProperty({ description: 'Número de registros de producción de la sesión' })
  records!: number;
}

/**
 * Forma de respuesta del endpoint GET /milk/farms/:farmId/sessions.
 * Espeja MilkingSession con relaciones `milker` (nombre) y `_count` (records).
 */
export class MilkingSessionListItemDto {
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

  @ApiProperty({ required: false, nullable: true, type: Number })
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

  @ApiProperty({ required: false, nullable: true, type: () => SessionListMilkerDto, description: 'Ordeñador asignado' })
  milker?: SessionListMilkerDto | null;

  @ApiProperty({ type: () => SessionCountDto })
  _count!: SessionCountDto;
}

/** Sobre paginado para el listado de sesiones de ordeño de una finca. */
export class PaginatedMilkingSessionResponseDto {
  @ApiProperty({ type: () => MilkingSessionListItemDto, isArray: true })
  data!: MilkingSessionListItemDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
