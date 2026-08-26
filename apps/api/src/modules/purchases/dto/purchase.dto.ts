import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsDateString,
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

export class CreatePurchaseItemDto {
  /** Si apunta a un insumo, al confirmar la compra entra a inventario. */
  @IsOptional() @IsUUID() supplyId?: string;
  @IsString() description!: string;
  @IsNumber() @Min(0.0001) quantity!: number;
  @IsOptional() @IsString() unit?: string;
  @IsNumber() @Min(0) unitPrice!: number;
}

export class CreatePurchaseDto {
  @IsOptional() @IsUUID() farmId?: string;
  @IsOptional() @IsUUID() counterpartyId?: string;
  @IsDateString() purchaseDate!: string;
  @IsOptional() @IsString() invoiceNumber?: string;
  /**
   * Tarifa de IVA en porcentaje (0, 5, 19…). El MONTO no se acepta del cliente:
   * se deriva de la suma de los ítems y la tarifa, en el servidor.
   */
  @IsOptional() @IsNumber() @Min(0) @Max(100) taxRate?: number;
  /**
   * Plazo en días. Si se omite, se toma el del proveedor. 0 = contado: la
   * compra nace saldada y no abre cuenta por pagar.
   */
  @IsOptional() @IsInt() @Min(0) @Max(365) paymentTermDays?: number;
  @IsOptional() @IsString() notes?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseItemDto)
  items!: CreatePurchaseItemDto[];
}

export class UpdatePurchaseDto {
  @IsOptional() @IsUUID() counterpartyId?: string;
  @IsOptional() @IsDateString() purchaseDate?: string;
  @IsOptional() @IsString() invoiceNumber?: string;
  /**
   * Tarifa de IVA en porcentaje (0, 5, 19…). El MONTO no se acepta del cliente:
   * se deriva de la suma de los ítems y la tarifa, en el servidor.
   */
  @IsOptional() @IsNumber() @Min(0) @Max(100) taxRate?: number;
  @IsOptional() @IsInt() @Min(0) @Max(365) paymentTermDays?: number;
  @IsOptional() @IsString() notes?: string;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => CreatePurchaseItemDto)
  items?: CreatePurchaseItemDto[];
}
