import { ApiProperty } from '@nestjs/swagger';
import { FinancialMovementType } from '@prisma/client';

/**
 * Forma de respuesta (contrato Swagger) de un movimiento financiero. Espeja
 * los campos escalares del modelo Prisma `FinancialMovement`. Documenta
 * /api/docs; NO altera el runtime (los endpoints devuelven la entidad Prisma).
 */
export class FinancialMovementResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({ format: 'uuid' })
  organizationId!: string;

  @ApiProperty({ format: 'uuid', required: false, nullable: true })
  farmId?: string | null;

  @ApiProperty({ enum: FinancialMovementType })
  type!: FinancialMovementType;

  @ApiProperty()
  category!: string;

  @ApiProperty({ type: Number, description: 'Monto del movimiento (decimal)' })
  amount!: number;

  @ApiProperty({ format: 'date-time' })
  txDate!: Date;

  @ApiProperty({ required: false, nullable: true })
  description?: string | null;

  @ApiProperty({ required: false, nullable: true })
  costCenter?: string | null;

  @ApiProperty({ required: false, nullable: true })
  reference?: string | null;

  @ApiProperty({ required: false, nullable: true })
  receiptUrl?: string | null;

  @ApiProperty({ format: 'date-time' })
  createdAt!: Date;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

/**
 * Objeto `meta` de la respuesta paginada de movimientos financieros.
 */
export class FinancialMovementMetaDto {
  @ApiProperty()
  page!: number;

  @ApiProperty()
  limit!: number;

  @ApiProperty()
  total!: number;

  @ApiProperty()
  totalPages!: number;
}

/**
 * Respuesta paginada del listado de movimientos financieros.
 * Envuelve `data: FinancialMovementResponseDto[]` más metadatos de paginación.
 */
export class PaginatedFinancialMovementDto {
  @ApiProperty({ type: () => FinancialMovementResponseDto, isArray: true })
  data!: FinancialMovementResponseDto[];

  @ApiProperty({ type: () => FinancialMovementMetaDto })
  meta!: FinancialMovementMetaDto;
}

/**
 * Elemento mensual del flujo de caja (cashflow).
 */
export class CashflowMonthDto {
  @ApiProperty({ description: 'Número de mes (1–12)' })
  month!: number;

  @ApiProperty({ type: Number })
  income!: number;

  @ApiProperty({ type: Number })
  expense!: number;

  @ApiProperty({ type: Number })
  balance!: number;
}

/**
 * Respuesta del flujo de caja mensual de un año.
 */
export class MonthlyCashflowResponseDto {
  @ApiProperty()
  year!: number;

  @ApiProperty({ type: () => CashflowMonthDto, isArray: true })
  months!: CashflowMonthDto[];

  @ApiProperty({ type: Number })
  ytdIncome!: number;

  @ApiProperty({ type: Number })
  ytdExpense!: number;

  @ApiProperty({ type: Number })
  ytdNet!: number;
}

/**
 * Elemento de la respuesta de resumen por categoría.
 */
export class CategorySummaryItemDto {
  @ApiProperty()
  category!: string;

  @ApiProperty({ type: Number })
  income!: number;

  @ApiProperty({ type: Number })
  expense!: number;

  @ApiProperty({ type: Number })
  net!: number;
}
