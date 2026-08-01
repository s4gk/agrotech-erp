import { ApiProperty } from '@nestjs/swagger';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta (contrato Swagger) de un schema de peritaje. Espeja los
 * campos escalares del modelo Prisma `PeritajeSchema`. Documenta /api/docs; NO
 * altera el runtime (los endpoints devuelven la entidad Prisma directamente).
 */
export class PeritajeSchemaResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  organizationId?: string | null;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  peritajeType!: string;

  @ApiProperty({ required: false, nullable: true })
  description?: string | null;

  @ApiProperty()
  version!: number;

  @ApiProperty({
    type: Object,
    description:
      'Array de secciones: [{ title, fields: [{ name, label, type, required, options?, placeholder?, helpText? }] }]',
  })
  sections!: Record<string, any>;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/** Sobre paginado `{ data, meta }` del listado de schemas de peritajes. */
export class PaginatedPeritajeSchemaResponseDto {
  @ApiProperty({ type: () => PeritajeSchemaResponseDto, isArray: true })
  data!: PeritajeSchemaResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
