import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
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
  /** Base gravable. Si se omite, se calcula como cantidad × precio unitario. */
  @IsOptional() @IsNumber() @Min(0) subtotal?: number;
  /**
   * Tarifa de IVA en porcentaje (0, 5, 19…). El MONTO del impuesto no se
   * acepta del cliente: se deriva de la base y la tarifa en el servidor.
   */
  @IsOptional() @IsNumber() @Min(0) @Max(100) taxRate?: number;
  /**
   * Plazo en días. Si se omite, se toma el del tercero. 0 = contado (la venta
   * nace saldada); > 0 abre una cuenta por cobrar con vencimiento.
   */
  @IsOptional() @IsInt() @Min(0) @Max(365) paymentTermDays?: number;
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
