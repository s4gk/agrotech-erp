import { ApiProperty } from '@nestjs/swagger';
import { PaymentStatus, PurchaseStatus } from '@prisma/client';
import { PageMetaDto } from '../../../../common/pagination/page-meta.dto';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Purchases. Espejan lo que
 * devuelve PurchasesService. Documentan /api/docs; NO alteran el runtime.
 */

export class PurchaseItemResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) purchaseId!: string;
  @ApiProperty({ required: false, nullable: true, format: 'uuid', description: 'Insumo que entra a inventario al confirmar' })
  supplyId?: string | null;
  @ApiProperty() description!: string;
  @ApiProperty({ type: Number }) quantity!: number;
  @ApiProperty() unit!: string;
  @ApiProperty({ type: Number }) unitPrice!: number;
  @ApiProperty({ type: Number }) totalAmount!: number;
}

export class CounterpartyMinDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty() legalName!: string;
}

export class PurchaseResponseDto {
  @ApiProperty({ format: 'uuid' }) id!: string;
  @ApiProperty({ format: 'uuid' }) organizationId!: string;
  @ApiProperty({ required: false, nullable: true, format: 'uuid' }) farmId?: string | null;
  @ApiProperty({ required: false, nullable: true, format: 'uuid' }) counterpartyId?: string | null;
  @ApiProperty({ format: 'date-time' }) purchaseDate!: Date;
  @ApiProperty({ required: false, nullable: true, format: 'date-time', description: 'Vencimiento; null si es de contado' })
  dueDate?: Date | null;
  @ApiProperty({ required: false, nullable: true }) invoiceNumber?: string | null;
  @ApiProperty({ type: Number, description: 'Suma de los ítems (recalculada en servidor)' })
  subtotal!: number;
  @ApiProperty({ type: Number }) taxAmount!: number;
  @ApiProperty({ type: Number, description: 'subtotal + taxAmount' }) totalAmount!: number;
  @ApiProperty({ type: Number }) paidAmount!: number;
  @ApiProperty({ enum: PaymentStatus }) paymentStatus!: PaymentStatus;
  @ApiProperty({ enum: PurchaseStatus, description: 'DRAFT no tiene efecto; CONFIRMED aplica inventario y egreso' })
  status!: PurchaseStatus;
  @ApiProperty({ required: false, nullable: true }) notes?: string | null;
  @ApiProperty({ format: 'date-time' }) createdAt!: Date;
  @ApiProperty({ format: 'date-time' }) updatedAt!: Date;

  @ApiProperty({ type: () => PurchaseItemResponseDto, isArray: true })
  items!: PurchaseItemResponseDto[];

  @ApiProperty({ required: false, nullable: true, type: () => CounterpartyMinDto })
  counterparty?: CounterpartyMinDto | null;
}

export class PaginatedPurchaseResponseDto {
  @ApiProperty({ type: () => PurchaseResponseDto, isArray: true }) data!: PurchaseResponseDto[];
  @ApiProperty({ type: () => PageMetaDto }) meta!: PageMetaDto;
}

export class PurchaseSummaryResponseDto {
  @ApiProperty({ type: Number, description: 'Total comprado en el año (confirmadas)' }) ytdTotal!: number;
  @ApiProperty({ type: Number, description: 'Número de compras confirmadas YTD' }) ytdCount!: number;
  @ApiProperty({ type: Number, description: 'Saldo pendiente con proveedores' }) payableBalance!: number;
  @ApiProperty({ type: Number, description: 'Compras aún en borrador' }) draftCount!: number;
}
