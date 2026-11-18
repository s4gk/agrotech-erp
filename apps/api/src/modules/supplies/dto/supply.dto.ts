import {
  IsString,
  IsOptional,
  IsNumber,
  Min,
  IsEnum,
  IsUUID,
  IsDateString,
} from 'class-validator';
import { SupplyCategory, SupplyTransactionType } from '@prisma/client';

export class CreateSupplyDto {
  @IsString() name!: string;
  @IsOptional() @IsUUID() farmId?: string;
  @IsOptional() @IsEnum(SupplyCategory) category?: SupplyCategory;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsNumber() @Min(0) currentStock?: number;
  @IsOptional() @IsNumber() @Min(0) minStock?: number;
  @IsOptional() @IsNumber() @Min(0) unitPrice?: number;
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsOptional() @IsString() supplierLot?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateSupplyDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsEnum(SupplyCategory) category?: SupplyCategory;
  @IsOptional() @IsString() unit?: string;
  @IsOptional() @IsNumber() @Min(0) minStock?: number;
  @IsOptional() @IsNumber() @Min(0) unitPrice?: number;
  @IsOptional() @IsDateString() expiresAt?: string;
  @IsOptional() @IsString() supplierLot?: string;
  @IsOptional() @IsString() notes?: string;
}

export class CreateTransactionDto {
  @IsUUID() supplyId!: string;
  @IsEnum(SupplyTransactionType) type!: SupplyTransactionType;
  @IsNumber() @Min(0.0001) quantity!: number;
  @IsOptional() @IsNumber() @Min(0) unitPrice?: number;
  @IsOptional() @IsString() reason?: string;
  @IsOptional() @IsString() reference?: string;
  @IsDateString() txDate!: string;
}

export class SetSupplyImageDto {
  /** data URL base64 (png/jpeg/webp, máx 8 MB decodificado). */
  @IsString() dataUrl!: string;
}
