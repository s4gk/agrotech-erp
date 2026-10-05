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
  IsBoolean,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MilkingShift, MilkingMethod, MilkDiscardReason } from '@agrotech/shared';

export class OpenSessionDto {
  /**
   * Id generado en el teléfono: permite abrir el turno SIN señal y colgarle
   * los litros en la cola antes de que el servidor lo conozca.
   */
  @ApiPropertyOptional({ description: 'UUID generado en el cliente (turno abierto sin señal)' })
  @IsOptional() @IsUUID('4') id?: string;

  @ApiProperty() @IsUUID() farmId!: string;

  @ApiProperty({ example: '2026-06-01' }) @IsDateString() sessionDate!: string;

  @ApiProperty({ enum: MilkingShift }) @IsEnum(MilkingShift) shift!: MilkingShift;

  @ApiPropertyOptional({ enum: MilkingMethod })
  @IsOptional() @IsEnum(MilkingMethod) method?: MilkingMethod;

  @ApiPropertyOptional() @IsOptional() @IsUUID() milkerId?: string;

  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
}

export class YieldRecordDto {
  @ApiProperty() @IsUUID() animalId!: string;

  @ApiProperty({ example: 12.5 }) @IsNumber() @Min(0) @Max(120) liters!: number;

  @ApiPropertyOptional() @IsOptional() @IsUUID() milkerId?: string;

  @ApiPropertyOptional({ example: 5.2 })
  @IsOptional() @IsNumber() @Min(0) conductivity?: number;

  @ApiPropertyOptional({ example: 37.5 })
  @IsOptional() @IsNumber() @Min(0) @Max(45) temperatureC?: number;

  @ApiPropertyOptional() @IsOptional() @IsBoolean() flagged?: boolean;

  @ApiPropertyOptional({ enum: MilkDiscardReason })
  @IsOptional() @IsEnum(MilkDiscardReason) discardReason?: MilkDiscardReason;
}

export class AddRecordsDto {
  @ApiProperty({ type: [YieldRecordDto] })
  @IsArray() @ValidateNested({ each: true }) @Type(() => YieldRecordDto)
  records!: YieldRecordDto[];
}

export class TankReadingDto {
  @ApiProperty() @IsUUID() farmId!: string;

  @ApiPropertyOptional() @IsOptional() @IsUUID() tankId?: string;

  @ApiProperty({ example: '2026-06-01T06:30:00Z' }) @IsDateString() readingAt!: string;

  @ApiPropertyOptional({ enum: MilkingShift })
  @IsOptional() @IsEnum(MilkingShift) shift?: MilkingShift;

  @ApiProperty({ example: 850 }) @IsNumber() @Min(0) volumeLiters!: number;

  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(45) temperatureC?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(10) fatPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(10) proteinPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sccThousands?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) cbtThousands?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(10) lactosePct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(20) totalSolidsPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() freezingPoint?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() source?: string;
  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
}

export class QualityTestDto {
  @ApiProperty() @IsUUID() animalId!: string;
  @ApiProperty({ example: '2026-06-01' }) @IsDateString() sampleDate!: string;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(10) fatPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(10) proteinPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() @Min(0) sccThousands?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) @Max(10) lactosePct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() @Min(0) ureaMgDl?: number;
  @ApiPropertyOptional() @IsOptional() @IsString() notes?: string;
}

export class OpenLactationDto {
  @ApiProperty() @IsUUID() animalId!: string;
  @ApiProperty({ example: '2026-05-01', description: 'Fecha de parto' })
  @IsDateString() calvingDate!: string;
  @ApiPropertyOptional({ description: 'Nº de lactancia; si se omite, se autoincrementa' })
  @IsOptional() @IsInt() @Min(1) lactationNumber?: number;
}

export class SettleQualityDto {
  @ApiProperty({ example: 1000 }) @IsNumber() @Min(0) volumeLiters!: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() fatPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() proteinPct?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() sccThousands?: number;
  @ApiPropertyOptional() @IsOptional() @IsInt() cbtThousands?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() temperatureC?: number;
  @ApiPropertyOptional() @IsOptional() @IsNumber() freezingPoint?: number;
}
