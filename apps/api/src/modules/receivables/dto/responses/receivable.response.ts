import { ApiProperty } from '@nestjs/swagger';
import {
  PaymentDirection,
  PaymentMethodKind,
  PaymentStatus,
} from '@prisma/client';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Receivables. Espejan lo que
 * devuelve ReceivablesService. Documentan /api/docs; NO alteran el runtime.
 */

export class PaymentAllocationResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) paymentId!: string;
  @ApiProperty({ required: false, nullable: true, format: 'uuid' }) saleId?: string | null;
  @ApiProperty({ required: false, nullable: true, format: 'uuid' }) purchaseId?: string | null;
  @ApiProperty({ type: Number, description: 'Monto cruzado (Decimal)' }) amount!: number;
  @ApiProperty({ format: 'date-time' }) createdAt!: Date;
}

export class CounterpartyMinDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() legalName!: string;
}

export class PaymentResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) organizationId!: string;
  @ApiProperty({ required: false, nullable: true, format: 'uuid' }) farmId?: string | null;
  @ApiProperty({ format: 'uuid' }) counterpartyId!: string;
  @ApiProperty({ enum: PaymentDirection }) direction!: PaymentDirection;
  @ApiProperty({ type: Number }) amount!: number;
  @ApiProperty({ type: Number, description: 'Remanente sin cruzar (abono a cuenta)' })
  unallocated!: number;
  @ApiProperty({ format: 'date-time' }) paidAt!: Date;
  @ApiProperty({ enum: PaymentMethodKind }) method!: PaymentMethodKind;
  @ApiProperty({ required: false, nullable: true }) reference?: string | null;
  @ApiProperty({ required: false, nullable: true }) notes?: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt!: Date;

  @ApiProperty({ type: () => PaymentAllocationResponseDto, isArray: true })
  allocations!: PaymentAllocationResponseDto[];

  @ApiProperty({ required: false, nullable: true, type: () => CounterpartyMinDto })
  counterparty?: CounterpartyMinDto | null;
}

export class PaginatedPaymentResponseDto {
  @ApiProperty({ type: () => PaymentResponseDto, isArray: true }) data!: PaymentResponseDto[];
  @ApiProperty({ type: () => PageMetaDto }) meta!: PageMetaDto;
}

// ─── Cartera por edades ──────────────────────────────────────────────────────

export class AgingBucketDto {
  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  counterpartyId?: string | null;
  @ApiProperty() legalName!: string;
  @ApiProperty({ type: Number, description: 'Documentos abiertos del tercero' }) docCount!: number;
  @ApiProperty({ type: Number, description: 'Saldo total adeudado' }) total!: number;
  @ApiProperty({ type: Number, description: 'Aún no vencido' }) current!: number;
  @ApiProperty({ type: Number, description: 'Vencido 1–30 días' }) d1_30!: number;
  @ApiProperty({ type: Number, description: 'Vencido 31–60 días' }) d31_60!: number;
  @ApiProperty({ type: Number, description: 'Vencido 61–90 días' }) d61_90!: number;
  @ApiProperty({ type: Number, description: 'Vencido más de 90 días' }) d90Plus!: number;
  @ApiProperty({ required: false, nullable: true, format: 'date-time' })
  oldestDueDate?: Date | null;
  @ApiProperty({ type: Number, description: 'Días de mora del documento más antiguo' })
  daysOverdue!: number;
}

export class AgingTotalsDto {
  @ApiProperty({ type: Number }) total!: number;
  @ApiProperty({ type: Number }) current!: number;
  @ApiProperty({ type: Number }) d1_30!: number;
  @ApiProperty({ type: Number }) d31_60!: number;
  @ApiProperty({ type: Number }) d61_90!: number;
  @ApiProperty({ type: Number }) d90Plus!: number;
  @ApiProperty({ type: Number, description: 'Suma de todos los tramos vencidos' }) overdue!: number;
  @ApiProperty({ type: Number, description: '% del saldo que está vencido' }) overduePercent!: number;
  @ApiProperty({ type: Number }) counterpartyCount!: number;
}

export class AgingResponseDto {
  @ApiProperty({ enum: PaymentDirection }) direction!: PaymentDirection;
  @ApiProperty({ description: 'Fecha de corte del cálculo (YYYY-MM-DD)' }) asOf!: string;
  @ApiProperty({ type: () => AgingTotalsDto }) totals!: AgingTotalsDto;
  @ApiProperty({ type: () => AgingBucketDto, isArray: true }) buckets!: AgingBucketDto[];
}

// ─── Estado de cuenta ────────────────────────────────────────────────────────

export class StatementCounterpartyDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() legalName!: string;
  @ApiProperty({ required: false, nullable: true }) taxId?: string | null;
  @ApiProperty() kind!: string;
  @ApiProperty({ type: Number }) paymentTermDays!: number;
  @ApiProperty({ required: false, nullable: true, type: Number }) creditLimit?: number | null;
}

export class StatementDocumentDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ required: false, nullable: true, format: 'date-time' }) dueDate?: Date | null;
  @ApiProperty({ required: false, nullable: true }) invoiceNumber?: string | null;
  @ApiProperty({ type: Number }) totalAmount!: number;
  @ApiProperty({ type: Number }) paidAmount!: number;
  @ApiProperty({ type: Number, description: 'totalAmount - paidAmount' }) balance!: number;
  @ApiProperty({ enum: PaymentStatus }) paymentStatus!: PaymentStatus;
}

export class StatementResponseDto {
  @ApiProperty({ type: () => StatementCounterpartyDto }) counterparty!: StatementCounterpartyDto;
  @ApiProperty({ type: Number, description: 'Total que el tercero nos debe' }) receivable!: number;
  @ApiProperty({ type: Number, description: 'Total que le debemos al tercero' }) payable!: number;
  @ApiProperty({ type: Number, description: 'receivable - payable' }) netBalance!: number;
  @ApiProperty({ required: false, nullable: true, type: Number, description: 'Cupo disponible (null si no hay cupo)' })
  creditAvailable?: number | null;
  @ApiProperty({ description: 'true si el saldo por cobrar supera el cupo' }) creditExceeded!: boolean;
  @ApiProperty({ type: () => StatementDocumentDto, isArray: true }) openSales!: StatementDocumentDto[];
  @ApiProperty({ type: () => StatementDocumentDto, isArray: true }) openPurchases!: StatementDocumentDto[];
  @ApiProperty({ type: () => PaymentResponseDto, isArray: true }) payments!: PaymentResponseDto[];
}

// ─── Resumen ─────────────────────────────────────────────────────────────────

export class ReceivablesSummaryResponseDto {
  @ApiProperty({ type: () => AgingTotalsDto }) receivable!: AgingTotalsDto;
  @ApiProperty({ type: () => AgingTotalsDto }) payable!: AgingTotalsDto;
  @ApiProperty({ type: Number, description: 'Por cobrar - por pagar' }) workingCapital!: number;
  @ApiProperty({ type: () => AgingBucketDto, isArray: true, description: 'Los 5 mayores deudores' })
  topDebtors!: AgingBucketDto[];
}
