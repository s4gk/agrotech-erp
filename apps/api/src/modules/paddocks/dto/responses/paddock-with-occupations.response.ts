import { ApiProperty } from '@nestjs/swagger';
import { PaddockResponseDto } from './paddock.response';
import { PaddockOccupationResponseDto } from './paddock-occupation.response';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta extendida de un potrero que incluye su historial de
 * ocupaciones. Usada por los endpoints list (incluye la ocupación activa)
 * y findOne (incluye todas las ocupaciones ordenadas por fecha).
 */
export class PaddockWithOccupationsResponseDto extends PaddockResponseDto {
  @ApiProperty({ type: () => PaddockOccupationResponseDto, isArray: true })
  occupations!: PaddockOccupationResponseDto[];
}

/** Sobre uniforme `{ data, meta }` para el listado de potreros. */
export class PaginatedPaddockResponseDto {
  @ApiProperty({ type: () => PaddockWithOccupationsResponseDto, isArray: true })
  data!: PaddockWithOccupationsResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
