import { ApiProperty } from '@nestjs/swagger';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Reports. Documentan
 * /api/docs; NO alteran el runtime. Los endpoints `/export` devuelven binario
 * y no se describen aquí.
 */

export class PeriodDto {
  @ApiProperty({ description: 'Inicio del periodo (YYYY-MM-DD)' }) from!: string;
  @ApiProperty({ description: 'Fin del periodo (YYYY-MM-DD)' }) to!: string;
}

export class IncomeStatementLineDto {
  @ApiProperty({ description: 'Categoría del movimiento' }) category!: string;
  @ApiProperty({ type: Number }) amount!: number;
  @ApiProperty({ type: Number, description: 'Nº de movimientos agregados' }) count!: number;
  @ApiProperty({ type: Number, description: 'Mismo concepto en el periodo anterior' })
  priorAmount!: number;
  @ApiProperty({ type: Number, description: 'amount - priorAmount' }) variation!: number;
  @ApiProperty({ required: false, nullable: true, type: Number, description: 'null si no había base previa' })
  variationPercent?: number | null;
  @ApiProperty({ type: Number, description: '% que representa sobre su total' }) sharePercent!: number;
}

export class IncomeStatementGroupDto {
  @ApiProperty({ type: () => IncomeStatementLineDto, isArray: true })
  lines!: IncomeStatementLineDto[];
  @ApiProperty({ type: Number }) total!: number;
  @ApiProperty({ type: Number }) priorTotal!: number;
}

export class IncomeStatementResponseDto {
  @ApiProperty({ type: () => PeriodDto }) period!: PeriodDto;
  @ApiProperty({ type: () => PeriodDto, description: 'Periodo anterior de igual duración' })
  comparedTo!: PeriodDto;
  @ApiProperty({ type: () => IncomeStatementGroupDto }) income!: IncomeStatementGroupDto;
  @ApiProperty({ type: () => IncomeStatementGroupDto }) expense!: IncomeStatementGroupDto;
  @ApiProperty({ type: Number, description: 'Ingresos - egresos del periodo' }) profit!: number;
  @ApiProperty({ type: Number }) priorProfit!: number;
  @ApiProperty({ type: Number }) profitVariation!: number;
  @ApiProperty({ required: false, nullable: true, type: Number }) marginPercent?: number | null;
  @ApiProperty({ required: false, nullable: true, type: Number }) priorMarginPercent?: number | null;
}

export class KardexSupplyDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() name!: string;
  @ApiProperty() unit!: string;
  @ApiProperty({ type: Number }) currentStock!: number;
  @ApiProperty({ type: Number }) minStock!: number;
}

export class KardexRowDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'date-time' }) txDate!: Date;
  @ApiProperty({ enum: ['IN', 'OUT'] }) type!: string;
  @ApiProperty({ required: false, nullable: true }) reason?: string | null;
  @ApiProperty({ required: false, nullable: true }) reference?: string | null;
  @ApiProperty({ type: Number }) quantityIn!: number;
  @ApiProperty({ type: Number }) quantityOut!: number;
  @ApiProperty({ required: false, nullable: true, type: Number }) unitPrice?: number | null;
  @ApiProperty({ required: false, nullable: true, type: Number, description: 'cantidad × costo unitario' })
  value?: number | null;
  @ApiProperty({ type: Number, description: 'Saldo corrido tras el movimiento' }) balance!: number;
}

export class KardexResponseDto {
  @ApiProperty({ type: () => KardexSupplyDto }) supply!: KardexSupplyDto;
  @ApiProperty({ type: () => PeriodDto }) period!: PeriodDto;
  @ApiProperty({ type: Number, description: 'Acumulado anterior al periodo' }) openingBalance!: number;
  @ApiProperty({ type: Number }) closingBalance!: number;
  @ApiProperty({ type: Number }) totalIn!: number;
  @ApiProperty({ type: Number }) totalOut!: number;
  @ApiProperty({ type: () => KardexRowDto, isArray: true }) rows!: KardexRowDto[];
}

// ─── Resumen de IVA ──────────────────────────────────────────────────────────

export class TaxLineDto {
  @ApiProperty({ type: Number, description: 'Tarifa en porcentaje (0, 5, 19…)' }) taxRate!: number;
  @ApiProperty({ type: Number }) documentCount!: number;
  @ApiProperty({ type: Number, description: 'Base gravable acumulada' }) base!: number;
  @ApiProperty({ type: Number, description: 'IVA acumulado' }) tax!: number;
  @ApiProperty({ type: Number, description: 'base + tax' }) total!: number;
}

export class TaxGroupDto {
  @ApiProperty({ type: () => TaxLineDto, isArray: true }) lines!: TaxLineDto[];
  @ApiProperty({ type: Number }) base!: number;
  @ApiProperty({ type: Number }) tax!: number;
  @ApiProperty({ type: Number }) total!: number;
  @ApiProperty({ type: Number }) documentCount!: number;
}

export class TaxSummaryResponseDto {
  @ApiProperty({ type: () => PeriodDto }) period!: PeriodDto;
  @ApiProperty({ type: () => TaxGroupDto, description: 'IVA generado en ventas' })
  generated!: TaxGroupDto;
  @ApiProperty({ type: () => TaxGroupDto, description: 'IVA descontable en compras confirmadas' })
  deductible!: TaxGroupDto;
  @ApiProperty({ type: Number, description: 'generado - descontable. Positivo = a pagar' })
  balance!: number;
  @ApiProperty({ description: '"A pagar" o "Saldo a favor"' }) balanceLabel!: string;
}
