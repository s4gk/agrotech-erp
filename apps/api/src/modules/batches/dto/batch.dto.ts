import {
  IsUUID,
  IsNumber,
  IsInt,
  Min,
  Max,
  IsDateString,
  IsOptional,
  IsString,
  IsEnum,
  IsArray,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { BatchType, FemaleAnimalStatus, MaleAnimalStatus } from '@agrotech/shared';

export class CreateBatchDto {
  @ApiProperty() @IsUUID() farmId!: string;
  @ApiProperty({ example: 'CEBA-2026-03' }) @IsString() code!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;
  @ApiProperty({ enum: BatchType }) @IsEnum(BatchType) batchType!: BatchType;
  @ApiPropertyOptional() @IsOptional() @IsUUID() paddockId?: string;
  @ApiPropertyOptional({ example: 480 }) @IsOptional() @IsNumber() @Min(0) targetWeightKg?: number;
  @ApiPropertyOptional({ example: '2026-12-01' }) @IsOptional() @IsDateString() targetDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() sireId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() serviceStart?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() serviceEnd?: string;
  @ApiPropertyOptional({ example: 21 }) @IsOptional() @IsInt() @Min(0) minQuarantineDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() releaseDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() protocol?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
  @ApiPropertyOptional({ type: [String] })
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) animalIds?: string[];
}

export class UpdateBatchDto {
  @ApiPropertyOptional() @IsOptional() @IsString() name?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() paddockId?: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) targetWeightKg?: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() targetDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsUUID() sireId?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() serviceStart?: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() serviceEnd?: string;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) minQuarantineDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsDateString() releaseDate?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() protocol?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
}

export class IntakeDto {
  @ApiProperty({ type: [String] })
  @IsArray() @IsUUID('all', { each: true }) animalIds!: string[];
  @ApiPropertyOptional({ example: '2026-06-01' }) @IsOptional() @IsDateString() date?: string;
}

export class TransferDto {
  @ApiProperty({ type: [String] })
  @IsArray() @IsUUID('all', { each: true }) animalIds!: string[];
  @ApiProperty() @IsUUID() toBatchId!: string;
  @ApiPropertyOptional({ example: '2026-06-01' }) @IsOptional() @IsDateString() date?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
}

export class RemoveDto {
  @ApiProperty({ type: [String] })
  @IsArray() @IsUUID('all', { each: true }) animalIds!: string[];
  @ApiProperty({ enum: ['SALE', 'DEATH', 'RELEASE'], example: 'SALE' })
  @IsString() reason!: string;
  @ApiPropertyOptional() @IsOptional() @IsDateString() date?: string;
}

export class GroupWeightItemDto {
  @ApiProperty() @IsUUID() animalId!: string;
  @ApiProperty({ example: 320.5 }) @IsNumber() @Min(1) @Max(2000) weightKg!: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(1) @Max(5) bodyConditionScore?: number;
}

export class GroupWeighingDto {
  @ApiProperty({ example: '2026-06-01' }) @IsDateString() weighDate!: string;
  @ApiPropertyOptional({ description: 'Modo báscula total: peso total + nº cabezas' })
  @IsOptional() @IsNumber() @Min(0) totalWeightKg?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) headCount?: number;
  @ApiPropertyOptional({ type: [GroupWeightItemDto], description: 'Modo lista individual' })
  @IsOptional() @IsArray() @ValidateNested({ each: true }) @Type(() => GroupWeightItemDto)
  weights?: GroupWeightItemDto[];
  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
}

export class BatchVaccinationDto {
  @ApiProperty({ example: 'Fiebre Aftosa' }) @IsString() vaccine!: string;
  @ApiProperty({ example: 2.5 }) @IsNumber() @Min(0) doseMl!: number;
  @ApiProperty({ example: 'Subcutánea' }) @IsString() route!: string;
  @ApiProperty({ example: '2026-06-01' }) @IsDateString() applicationDate!: string;
  @ApiPropertyOptional({ example: 0 }) @IsOptional() @IsInt() @Min(0) milkWithholdDays?: number;
  @ApiPropertyOptional({ example: 21 }) @IsOptional() @IsInt() @Min(0) meatWithholdDays?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() veterinarian?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() lotNumber?: string;
  @ApiPropertyOptional({ type: [String], description: 'Subconjunto; por defecto todos los miembros' })
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) animalIds?: string[];
}

export class StatusChangeDto {
  @ApiPropertyOptional({ enum: FemaleAnimalStatus })
  @IsOptional() @IsEnum(FemaleAnimalStatus) femaleStatus?: FemaleAnimalStatus;
  @ApiPropertyOptional({ enum: MaleAnimalStatus })
  @IsOptional() @IsEnum(MaleAnimalStatus) maleStatus?: MaleAnimalStatus;
  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
}

export class MovePaddockDto {
  @ApiProperty() @IsUUID() paddockId!: string;
  @ApiPropertyOptional({ example: 30 }) @IsOptional() @IsInt() @Min(1) plannedDays?: number;
}

export class SplitDto {
  @ApiProperty({ example: 'PESO', enum: ['PESO', 'SEXO', 'MANUAL'] })
  @IsString() criterion!: string;
  @ApiPropertyOptional({ example: 350, description: 'Umbral de peso (kg) para criterio PESO' })
  @IsOptional() @IsNumber() threshold?: number;
  @ApiProperty({ example: 'CEBA-2026-03-B' }) @IsString() newBatchCode!: string;
  @ApiPropertyOptional({ type: [String], description: 'IDs para criterio MANUAL' })
  @IsOptional() @IsArray() @IsUUID('all', { each: true }) animalIds?: string[];
}

export class MergeDto {
  @ApiProperty({ type: [String] })
  @IsArray() @IsUUID('all', { each: true }) sourceBatchIds!: string[];
  @ApiProperty() @IsUUID() targetBatchId!: string;
}
