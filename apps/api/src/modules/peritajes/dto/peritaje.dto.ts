import {
  IsArray,
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { PeritajeStatus } from '@prisma/client';

export class PeritajeFieldDto {
  @IsString() name!: string;
  @IsString() label!: string;
  @IsString() type!: 'text' | 'textarea' | 'number' | 'date' | 'select' | 'boolean' | 'photo';
  @IsOptional() @IsBoolean() required?: boolean;
  @IsOptional() @IsArray() @IsString({ each: true }) options?: string[];
  @IsOptional() @IsString() placeholder?: string;
  @IsOptional() @IsString() helpText?: string;
}

export class PeritajeSectionDto {
  @IsString() title!: string;
  @IsArray() @ValidateNested({ each: true }) @Type(() => PeritajeFieldDto)
  fields!: PeritajeFieldDto[];
}

export class CreatePeritajeSchemaDto {
  @IsString() name!: string;
  @IsString() peritajeType!: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsInt() @Min(1) version?: number;
  @IsArray() @ValidateNested({ each: true }) @Type(() => PeritajeSectionDto)
  sections!: PeritajeSectionDto[];
}

export class UpdatePeritajeSchemaDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsString() description?: string;
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => PeritajeSectionDto)
  sections?: PeritajeSectionDto[];
  @IsOptional() @IsBoolean() isActive?: boolean;
}

export class CreatePeritajeDto {
  @IsUUID() schemaId!: string;
  @IsOptional() @IsUUID() farmId?: string;
  @IsOptional() @IsUUID() animalId?: string;
  @IsString() peritajeNumber!: string;
  @IsString() peritoName!: string;
  @IsOptional() @IsString() peritoTaxId?: string;
  @IsDateString() peritajeDate!: string;
  @IsObject() responses!: Record<string, unknown>;
  @IsOptional() @IsArray() photos?: Array<{ dataUrl: string; caption?: string; addedAt?: string }>;
  @IsOptional() @IsString() signature?: string;
  @IsOptional() @IsEnum(PeritajeStatus) status?: PeritajeStatus;
  @IsOptional() @IsString() notes?: string;
}

export class UpdatePeritajeDto {
  @IsOptional() @IsObject() responses?: Record<string, unknown>;
  @IsOptional() @IsArray() photos?: Array<{ dataUrl: string; caption?: string; addedAt?: string }>;
  @IsOptional() @IsString() signature?: string;
  @IsOptional() @IsEnum(PeritajeStatus) status?: PeritajeStatus;
  @IsOptional() @IsString() notes?: string;
}
