import { ApiProperty } from '@nestjs/swagger';
import { SaleType, PaymentStatus } from '@prisma/client';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Sales. Espeja los campos
 * escalares de los modelos Prisma `Sale`, `SaleItem` y la proyección
 * `counterparty` tal como los devuelven los métodos de SalesService.
 * Documenta /api/docs; NO altera el runtime.
 */

// ─── SaleItem ────────────────────────────────────────────────────────────────

export class SaleItemResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  saleId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid', description: 'ID del animal vendido (si aplica)' })
  animalId?: string | null;

  @ApiProperty()
  description!: string;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Peso en kg (Decimal)' })
  weightKg?: number | null;

  @ApiProperty({ type: Number, description: 'Precio unitario (Decimal)' })
  unitPrice!: number;

  @ApiProperty({ type: Number, description: 'Monto total del ítem (Decimal)' })
  totalAmount!: number;
}

// ─── Counterparty embebido (proyección list: id+legalName; findOne: completo) ─

/** Proyección mínima de contraparte usada en la lista de ventas */
export class CounterpartyMinDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  legalName!: string;
}

// ─── Sale ─────────────────────────────────────────────────────────────────────

export class SaleResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  farmId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  counterpartyId?: string | null;

  @ApiProperty({ enum: SaleType })
  saleType!: SaleType;

  @ApiProperty({ format: 'date-time' })
  saleDate!: Date;

  @ApiProperty({ type: Number, description: 'Cantidad vendida (Decimal)' })
  quantity!: number;

  @ApiProperty()
  unit!: string;

  @ApiProperty({ type: Number, description: 'Precio unitario (Decimal)' })
  unitPrice!: number;

  @ApiProperty({ type: Number, description: 'Monto total (Decimal)' })
  totalAmount!: number;

  @ApiProperty({ type: Number, description: 'Base gravable (Decimal)' })
  subtotal!: number;

  @ApiProperty({ type: Number, description: 'Impuestos (Decimal)' })
  taxAmount!: number;

  @ApiProperty({ type: Number, description: 'Abonado a la fecha (Decimal)' })
  paidAmount!: number;

  @ApiProperty({ enum: PaymentStatus, description: 'Estado de pago del documento' })
  paymentStatus!: PaymentStatus;

  @ApiProperty({ required: false, nullable: true, format: 'date-time', description: 'Vencimiento; null en ventas de contado' })
  dueDate?: Date | null;

  @ApiProperty({ required: false, nullable: true })
  paymentMethod?: string | null;

  @ApiProperty({ required: false, nullable: true })
  invoiceNumber?: string | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;

  /** Ítems de la venta (siempre incluidos vía `include: { items: true }`) */
  @ApiProperty({ type: () => SaleItemResponseDto, isArray: true })
  items!: SaleItemResponseDto[];

  /** Contraparte — proyección mínima en lista, null si no existe */
  @ApiProperty({ required: false, nullable: true, type: () => CounterpartyMinDto })
  counterparty?: CounterpartyMinDto | null;
}

// ─── Paginated list ──────────────────────────────────────────────────────────

/** Sobre paginado `{ data, meta }` del listado de ventas. */
export class PaginatedSaleResponseDto {
  @ApiProperty({ type: () => SaleResponseDto, isArray: true })
  data!: SaleResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}

// ─── Profitability (KPI computado) ───────────────────────────────────────────

export class ProfitabilityResponseDto {
  @ApiProperty({ type: Number, description: 'Ingresos totales YTD' })
  ytdRevenue!: number;

  @ApiProperty({ type: Number, description: 'Gastos totales YTD' })
  ytdExpense!: number;

  @ApiProperty({ type: Number, description: 'Utilidad neta YTD (revenue - expense)' })
  ytdProfit!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Margen de utilidad % (null si sin ingresos)' })
  profitMarginPercent?: number | null;

  @ApiProperty({ type: Object, description: 'Ingresos YTD desglosados por SaleType (clave → número)' })
  revenueByType!: Record<string, number>;

  @ApiProperty({ type: Number, description: 'Número total de ventas YTD' })
  salesCount!: number;

  @ApiProperty({ type: Number, description: 'Número de animales vendidos YTD (ítems de tipos pecuarios)' })
  animalsSold!: number;
}
