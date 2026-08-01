import {
  IsString,
  IsOptional,
  IsNumber,
  Min,
  IsEnum,
  IsUUID,
  IsDateString,
  IsInt,
} from 'class-validator';
import { PaddockStatus } from '@prisma/client';

export class CreatePaddockDto {
  @IsString() name!: string;
  @IsOptional() @IsNumber() @Min(0) hectares?: number;
  @IsOptional() @IsString() mainForage?: string;
  @IsOptional() @IsEnum(PaddockStatus) status?: PaddockStatus;
  @IsOptional() @IsString() notes?: string;
}

export class UpdatePaddockDto {
  @IsOptional() @IsString() name?: string;
  @IsOptional() @IsNumber() @Min(0) hectares?: number;
  @IsOptional() @IsString() mainForage?: string;
  @IsOptional() @IsEnum(PaddockStatus) status?: PaddockStatus;
  @IsOptional() @IsString() notes?: string;
}

export class StartOccupationDto {
  @IsUUID() paddockId!: string;
  @IsDateString() startDate!: string;
  @IsInt() @Min(1) plannedDays!: number;
  @IsOptional() @IsInt() @Min(0) headCount?: number;
  @IsOptional() @IsString() batchLabel?: string;
  @IsOptional() @IsString() notes?: string;
}

export class EndOccupationDto {
  @IsOptional() @IsDateString() actualEndDate?: string;
  @IsOptional() @IsString() notes?: string;
}
