import { IsString, IsDateString, IsOptional, IsNumber, Min, IsUUID, IsArray } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateVaccinationDto {
  @ApiProperty({ example: ['uuid-1', 'uuid-2'], description: 'IDs de animales a vacunar' })
  @IsArray() @IsUUID('all', { each: true })
  animalIds!: string[];

  @ApiProperty({ example: 'Fiebre Aftosa' })
  @IsString()
  vaccine!: string;

  @ApiProperty({ example: 'LOTE-2025-001', required: false })
  @IsOptional() @IsString()
  lotNumber?: string;

  @ApiProperty({ example: 2.5 })
  @IsNumber() @Min(0)
  doseMl!: number;

  @ApiProperty({ example: 'Subcutánea' })
  @IsString()
  route!: string;

  @ApiProperty({ example: '2026-03-15' })
  @IsDateString()
  applicationDate!: string;

  @ApiProperty({ example: 0, description: 'Días de retiro para leche' })
  @IsOptional() @IsNumber() @Min(0)
  milkWithholdDays?: number;

  @ApiProperty({ example: 21, description: 'Días de retiro para carne' })
  @IsOptional() @IsNumber() @Min(0)
  meatWithholdDays?: number;

  @ApiProperty({ example: 'Dr. Carlos Pérez', required: false })
  @IsOptional() @IsString()
  veterinarian?: string;

  @ApiProperty({ required: false })
  @IsOptional() @IsString()
  notes?: string;
}
