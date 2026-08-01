import { ApiProperty } from '@nestjs/swagger';
import { CounterpartyKind, SaleType } from '@prisma/client';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * Forma de respuesta (contrato Swagger) de una contraparte (cliente/proveedor).
 * Espeja los campos escalares del modelo Prisma `Counterparty`. Documenta
 * /api/docs; NO altera el runtime (los endpoints devuelven la entidad Prisma).
 */
export class CounterpartyResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ enum: CounterpartyKind })
  kind!: CounterpartyKind;

  @ApiProperty()
  legalName!: string;

  @ApiProperty({ required: false, nullable: true })
  tradeName?: string | null;

  @ApiProperty({ required: false, nullable: true })
  taxId?: string | null;

  @ApiProperty({ required: false, nullable: true })
  contactName?: string | null;

  @ApiProperty({ required: false, nullable: true })
  phone?: string | null;

  @ApiProperty({ required: false, nullable: true })
  email?: string | null;

  @ApiProperty({ required: false, nullable: true })
  address?: string | null;

  @ApiProperty({ required: false, nullable: true })
  city?: string | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/**
 * Venta resumida incluida en el detalle de una contraparte.
 * Refleja los campos seleccionados por el `include` de `findOne`.
 */
export class CounterpartySaleSummaryDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'date-time' })
  saleDate!: Date;

  @ApiProperty({ enum: SaleType })
  saleType!: SaleType;

  @ApiProperty({ type: Number })
  quantity!: number;

  @ApiProperty()
  unit!: string;

  @ApiProperty({ type: Number })
  totalAmount!: number;

  @ApiProperty({ required: false, nullable: true })
  invoiceNumber?: string | null;
}

/**
 * Contraparte con historial de ventas recientes (hasta 20).
 * Corresponde al shape devuelto por `findOne` (incluye `sales`).
 */
export class CounterpartyWithSalesResponseDto extends CounterpartyResponseDto {
  @ApiProperty({ type: () => CounterpartySaleSummaryDto, isArray: true })
  sales!: CounterpartySaleSummaryDto[];
}

/**
 * Contraparte con conteo de ventas (incluido en el listado `list`).
 * Corresponde al shape devuelto por `list` (incluye `_count.sales`).
 */
export class CounterpartyCountDto {
  @ApiProperty()
  sales!: number;
}

export class CounterpartyWithCountResponseDto extends CounterpartyResponseDto {
  @ApiProperty({ type: () => CounterpartyCountDto })
  _count!: CounterpartyCountDto;
}

/** Sobre paginado `{ data, meta }` del listado de contrapartes. */
export class PaginatedCounterpartyResponseDto {
  @ApiProperty({ type: () => CounterpartyWithCountResponseDto, isArray: true })
  data!: CounterpartyWithCountResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}
