import { ApiProperty } from '@nestjs/swagger';
import { FarmType } from '@prisma/client';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta (contrato Swagger) de una finca. Espeja los campos
 * escalares del modelo Prisma `Farm`. Documenta /api/docs; NO altera el runtime
 * (los endpoints devuelven la entidad Prisma; los campos sensibles ya los
 * filtra el `omit` global de PrismaService).
 */
export class FarmResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ required: false, nullable: true })
  location?: string | null;

  @ApiProperty({ required: false, nullable: true })
  municipality?: string | null;

  @ApiProperty({ required: false, nullable: true })
  department?: string | null;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Hectáreas (decimal)' })
  hectares?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  latitude?: number | null;

  @ApiProperty({ required: false, nullable: true, type: Number })
  longitude?: number | null;

  @ApiProperty({ enum: FarmType })
  farmType!: FarmType;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/** Sobre uniforme `{ data, meta }` para el listado de fincas. */
export class PaginatedFarmResponseDto {
  @ApiProperty({ type: () => FarmResponseDto, isArray: true })
  data!: FarmResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
