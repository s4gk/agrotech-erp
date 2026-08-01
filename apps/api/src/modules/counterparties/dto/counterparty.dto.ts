import { IsEnum, IsOptional, IsString } from 'class-validator';
import { CounterpartyKind } from '@prisma/client';

export class CreateCounterpartyDto {
  @IsEnum(CounterpartyKind) kind!: CounterpartyKind;
  @IsString() legalName!: string;
  @IsOptional() @IsString() tradeName?: string;
  @IsOptional() @IsString() taxId?: string;
  @IsOptional() @IsString() contactName?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() notes?: string;
}

export class UpdateCounterpartyDto {
  @IsOptional() @IsEnum(CounterpartyKind) kind?: CounterpartyKind;
  @IsOptional() @IsString() legalName?: string;
  @IsOptional() @IsString() tradeName?: string;
  @IsOptional() @IsString() taxId?: string;
  @IsOptional() @IsString() contactName?: string;
  @IsOptional() @IsString() phone?: string;
  @IsOptional() @IsString() email?: string;
  @IsOptional() @IsString() address?: string;
  @IsOptional() @IsString() city?: string;
  @IsOptional() @IsString() notes?: string;
}
