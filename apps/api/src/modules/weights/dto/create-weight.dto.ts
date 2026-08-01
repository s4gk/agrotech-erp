import { IsUUID, IsNumber, Min, Max, IsDateString, IsOptional, IsString } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateWeightDto {
  @ApiProperty()
  @IsUUID()
  animalId!: string;

  @ApiProperty({ example: 320.5 })
  @IsNumber() @Min(1) @Max(2000)
  weightKg!: number;

  @ApiProperty({ example: '2026-03-15' })
  @IsDateString()
  weightDate!: string;

  @ApiProperty({ example: 3, description: 'Condición corporal 1-5', required: false })
  @IsOptional() @IsNumber() @Min(1) @Max(5)
  bodyConditionScore?: number;

  @ApiProperty({ required: false })
  @IsOptional() @IsString()
  notes?: string;
}
