import { ApiProperty } from '@nestjs/swagger';

/** Metadatos de paginación del sobre uniforme `{ data, meta }`. */
export class PageMetaDto {
  @ApiProperty({ example: 1, description: 'Página actual (1-based)' })
  page!: number;

  @ApiProperty({ example: 50, description: 'Tamaño de página efectivo' })
  limit!: number;

  @ApiProperty({ example: 137, description: 'Total de registros que cumplen el filtro' })
  total!: number;

  @ApiProperty({ example: 3, description: 'Número total de páginas' })
  totalPages!: number;
}
