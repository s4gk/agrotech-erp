import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PaymentDirection, PaymentMethodKind } from '@prisma/client';

/** Cruce explícito de un abono contra un documento. */
export class CreateAllocationDto {
  @IsOptional() @IsUUID() saleId?: string;
  @IsOptional() @IsUUID() purchaseId?: string;
  @IsNumber() @Min(0.01) amount!: number;
}

export class CreatePaymentDto {
  @IsUUID() counterpartyId!: string;
  @IsEnum(PaymentDirection) direction!: PaymentDirection;
  @IsNumber() @Min(0.01) amount!: number;
  @IsDateString() paidAt!: string;

  @IsOptional() @IsUUID() farmId?: string;
  @IsOptional() @IsEnum(PaymentMethodKind) method?: PaymentMethodKind;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsString() notes?: string;

  /**
   * Cruces explícitos. Si se omite, el abono se aplica automáticamente a los
   * documentos abiertos del tercero, del más antiguo al más reciente (FIFO).
   */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CreateAllocationDto)
  allocations?: CreateAllocationDto[];
}
