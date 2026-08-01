import { ApiProperty } from '@nestjs/swagger';
import { BatchEventType } from '@prisma/client';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta (contrato Swagger) de un evento de lote. Espeja los campos
 * escalares del modelo Prisma `BatchEvent`. Documenta /api/docs; NO altera el
 * runtime (los endpoints devuelven la entidad Prisma directamente).
 */
export class BatchEventResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  batchId!: string;

  @ApiProperty({ enum: BatchEventType })
  eventType!: BatchEventType;

  @ApiProperty({ format: 'date-time' })
  eventDate!: Date;

  @ApiProperty()
  affectedCount!: number;

  @ApiProperty({ type: Object, description: 'Payload libre del evento (JSON)' })
  data!: Record<string, any>;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  createdById?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}

/** Sobre paginado para el historial de eventos de un lote. */
export class PaginatedBatchEventResponseDto {
  @ApiProperty({ type: () => BatchEventResponseDto, isArray: true })
  data!: BatchEventResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
