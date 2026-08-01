import { ApiProperty } from '@nestjs/swagger';
import { PeritajeStatus } from '@prisma/client';
import { PeritajeSchemaResponseDto } from './peritaje-schema.response';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Referencia reducida al schema embebida en la lista de peritajes (sólo los
 * campos seleccionados por el `select` de `listPeritajes`).
 */
export class PeritajeSchemaRefDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  peritajeType!: string;
}

/**
 * Forma de respuesta (contrato Swagger) de un peritaje. Espeja los campos
 * escalares del modelo Prisma `Peritaje` más la relación `schema` incluida
 * en todos los endpoints de escritura y en `findPeritaje`. En la lista se
 * usa `PeritajeListItemResponseDto` (schema reducido). Documenta /api/docs; NO
 * altera el runtime.
 */
export class PeritajeResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  farmId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  animalId?: string | null;

  @ApiProperty({ format: 'uuid' })
  schemaId!: string;

  @ApiProperty()
  peritajeNumber!: string;

  @ApiProperty()
  peritoName!: string;

  @ApiProperty({ required: false, nullable: true })
  peritoTaxId?: string | null;

  @ApiProperty({ format: 'date-time' })
  peritajeDate!: Date;

  @ApiProperty({ type: Object, description: 'Mapa flat { fieldName: value } con las respuestas del peritaje' })
  responses!: Record<string, any>;

  @ApiProperty({
    type: Object,
    description: 'Array de { dataUrl, caption?, addedAt? } con las fotos del peritaje',
  })
  photos!: Record<string, any>;

  @ApiProperty({ required: false, nullable: true })
  signature?: string | null;

  @ApiProperty({ enum: PeritajeStatus })
  status!: PeritajeStatus;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  @ApiProperty({ type: () => PeritajeSchemaResponseDto })
  schema!: PeritajeSchemaResponseDto;
}

/**
 * Forma de respuesta de un peritaje en la lista (schema reducido al `select`
 * usado por `listPeritajes`).
 */
export class PeritajeListItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  farmId?: string | null;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  animalId?: string | null;

  @ApiProperty({ format: 'uuid' })
  schemaId!: string;

  @ApiProperty()
  peritajeNumber!: string;

  @ApiProperty()
  peritoName!: string;

  @ApiProperty({ required: false, nullable: true })
  peritoTaxId?: string | null;

  @ApiProperty({ format: 'date-time' })
  peritajeDate!: Date;

  @ApiProperty({ type: Object, description: 'Mapa flat { fieldName: value }' })
  responses!: Record<string, any>;

  @ApiProperty({ type: Object, description: 'Array de fotos { dataUrl, caption?, addedAt? }' })
  photos!: Record<string, any>;

  @ApiProperty({ required: false, nullable: true })
  signature?: string | null;

  @ApiProperty({ enum: PeritajeStatus })
  status!: PeritajeStatus;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  @ApiProperty({ type: () => PeritajeSchemaRefDto })
  schema!: PeritajeSchemaRefDto;
}

/** Sobre paginado `{ data, meta }` del listado de peritajes. */
export class PaginatedPeritajeResponseDto {
  @ApiProperty({ type: () => PeritajeListItemResponseDto, isArray: true })
  data!: PeritajeListItemResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}

/**
 * Respuesta del endpoint `GET /peritajes/next-number`.
 */
export class PeritajeNextNumberResponseDto {
  @ApiProperty({ description: 'Número sugerido para el próximo peritaje del año, e.g. PER-2026-0001' })
  suggested!: string;
}
