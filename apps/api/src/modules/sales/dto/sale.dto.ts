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
import { SaleType } from '@prisma/client';

export class CreateSaleItemDto {
  @IsOptional() @IsUUID() animalId?: string;
  @IsString() description!: string;
  @IsOptional() @IsNumber() @Min(0) weightKg?: number;
  @IsNumber() @Min(0) unitPrice!: number;
  @IsNumber() @Min(0) totalAmount!: number;
}

export class CreateSaleDto {
  @IsUUID() farmId!: string;
  @IsOptional() @IsUUID() counterpartyId?: string;
  @IsEnum(SaleType) saleType!: SaleType;
  @IsDateString() saleDate!: string;
  @IsNumber() @Min(0.0001) quantity!: number;
  @IsString() unit!: string;
  @IsNumber() @Min(0) unitPrice!: number;
  @IsNumber() @Min(0) totalAmount!: number;
  @IsOptional() @IsString() paymentMethod?: string;
  @IsOptional() @IsString() invoiceNumber?: string;
  @IsOptional() @IsString() notes?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(500)
  @ValidateNested({ each: true })
  @Type(() => CreateSaleItemDto)
  items?: CreateSaleItemDto[];
}
