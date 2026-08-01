import {
  IsString,
  IsOptional,
  IsNumber,
  Min,
  IsEnum,
  IsDateString,
  IsUUID,
} from 'class-validator';
import { FinancialMovementType } from '@prisma/client';

export class CreateMovementDto {
  @IsEnum(FinancialMovementType) type!: FinancialMovementType;
  @IsString() category!: string;
  @IsNumber() @Min(0.01) amount!: number;
  @IsDateString() txDate!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsUUID() farmId?: string;
  @IsOptional() @IsString() costCenter?: string;
  @IsOptional() @IsString() reference?: string;
  @IsOptional() @IsString() receiptUrl?: string;
}

export class UpdateMovementDto {
  @IsOptional() @IsString() category?: string;
  @IsOptional() @IsNumber() @Min(0.01) amount?: number;
  @IsOptional() @IsDateString() txDate?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsString() costCenter?: string;
  @IsOptional() @IsString() reference?: string;
}
