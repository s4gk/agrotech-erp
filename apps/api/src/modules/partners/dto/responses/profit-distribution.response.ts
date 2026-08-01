import { ApiProperty } from '@nestjs/swagger';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta (contrato Swagger) de un renglón de distribución de utilidades.
 * Espeja los campos escalares del modelo Prisma `ProfitDistributionShare`.
 * Documenta /api/docs; NO altera el runtime.
 */
export class ProfitDistributionShareResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  distributionId!: string;

  @ApiProperty({ format: 'uuid' })
  partnerId!: string;

  @ApiProperty()
  partnerName!: string;

  @ApiProperty({ type: Number, description: 'Porcentaje de participación del socio, Decimal(7,4)' })
  sharePercent!: number;

  @ApiProperty({ type: Number, description: 'Monto asignado al socio, Decimal(14,2)' })
  amount!: number;
}

/**
 * Forma de respuesta (contrato Swagger) de una distribución de utilidades.
 * Espeja los campos escalares del modelo Prisma `ProfitDistribution` más
 * la relación `shares` que siempre se incluye con `include`.
 * Documenta /api/docs; NO altera el runtime.
 */
export class ProfitDistributionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty()
  periodLabel!: string;

  @ApiProperty({ format: 'date-time', description: 'Inicio del período' })
  periodFrom!: Date;

  @ApiProperty({ format: 'date-time', description: 'Fin del período' })
  periodTo!: Date;

  @ApiProperty({ type: Number, description: 'Utilidad total a distribuir, Decimal(14,2)' })
  totalProfit!: number;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ type: ProfitDistributionShareResponseDto, isArray: true })
  shares!: ProfitDistributionShareResponseDto[];
}

/** Sobre paginado `{ data, meta }` del listado de distribuciones de utilidades. */
export class PaginatedProfitDistributionResponseDto {
  @ApiProperty({ type: () => ProfitDistributionResponseDto, isArray: true })
  data!: ProfitDistributionResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
