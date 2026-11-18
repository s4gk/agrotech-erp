import { ApiProperty } from '@nestjs/swagger';
import { SupplyCategory, SupplyTransactionType } from '@prisma/client';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Supplies. Espeja los campos
 * escalares de los modelos Prisma `Supply` y `SupplyTransaction`, y la forma
 * del objeto computado devuelto por `summary()`.
 * Documenta /api/docs; NO altera el runtime.
 */

// ─── SupplyTransaction ────────────────────────────────────────────────────────

export class SupplyTransactionResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid' })
  supplyId!: string;

  @ApiProperty({ enum: SupplyTransactionType })
  type!: SupplyTransactionType;

  @ApiProperty({ type: Number, description: 'Cantidad movida (Decimal)' })
  quantity!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Precio unitario al momento del movimiento (Decimal)' })
  unitPrice?: number | null;

  @ApiProperty({ required: false, nullable: true })
  reason?: string | null;

  @ApiProperty({ required: false, nullable: true })
  reference?: string | null;

  @ApiProperty({ format: 'date-time' })
  txDate!: Date;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;
}

// ─── Supply ───────────────────────────────────────────────────────────────────

export class SupplyResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  farmId?: string | null;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: SupplyCategory })
  category!: SupplyCategory;

  @ApiProperty()
  unit!: string;

  @ApiProperty({ type: Number, description: 'Stock actual (Decimal)' })
  currentStock!: number;

  @ApiProperty({ type: Number, description: 'Stock mínimo (Decimal)' })
  minStock!: number;

  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Precio unitario (Decimal)' })
  unitPrice?: number | null;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  expiresAt?: Date | null;

  @ApiProperty({ required: false, nullable: true })
  supplierLot?: string | null;

  @ApiProperty({ required: false, nullable: true })
  notes?: string | null;

  @ApiProperty({ required: false, nullable: true, description: 'Ruta de la foto (autenticada)' })
  imageUrl?: string | null;

  @ApiProperty()
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/** Sobre paginado `{ data, meta }` del listado de insumos. */
export class PaginatedSupplyResponseDto {
  @ApiProperty({ type: () => SupplyResponseDto, isArray: true })
  data!: SupplyResponseDto[];

  @ApiProperty({ type: () => PageMetaDto })
  meta!: PageMetaDto;
}

/** Supply con historial de transacciones (devuelto por findOne) */
export class SupplyWithTransactionsResponseDto extends SupplyResponseDto {
  @ApiProperty({ type: () => SupplyTransactionResponseDto, isArray: true, description: 'Últimas 30 transacciones ordenadas por fecha desc' })
  transactions!: SupplyTransactionResponseDto[];
}

// ─── Summary (KPI computado) ─────────────────────────────────────────────────

export class SupplySummaryLowStockItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty()
  unit!: string;

  @ApiProperty({ type: Number })
  currentStock!: number;

  @ApiProperty({ type: Number })
  minStock!: number;
}

export class SupplySummaryExpiringSoonItemDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  expiresAt?: Date | null;
}

export class SupplySummaryResponseDto {
  @ApiProperty({ type: Number, description: 'Total de insumos activos' })
  totalSupplies!: number;

  @ApiProperty({ type: Number, description: 'Insumos con stock ≤ stock mínimo' })
  lowStockCount!: number;

  @ApiProperty({ type: Number, description: 'Insumos que vencen en los próximos 30 días' })
  expiringSoonCount!: number;

  @ApiProperty({ type: () => SupplySummaryLowStockItemDto, isArray: true })
  lowStock!: SupplySummaryLowStockItemDto[];

  @ApiProperty({ type: () => SupplySummaryExpiringSoonItemDto, isArray: true })
  expiringSoon!: SupplySummaryExpiringSoonItemDto[];

  @ApiProperty({ type: Object, description: 'Valor de inventario desglosado por SupplyCategory (clave → número)' })
  valueByCategory!: Record<string, number>;

  @ApiProperty({ type: Number, description: 'Valor total del inventario activo' })
  totalValue!: number;
}
