import { IsString, IsDateString, IsOptional, IsNumber, Min, IsUUID } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class CreateTreatmentDto {
  @ApiProperty()
  @IsUUID()
  animalId!: string;

  @ApiProperty({ example: 'Mastitis aguda' })
  @IsString()
  diagnosis!: string;

  @ApiProperty({ example: 'Oxitetraciclina 200mg/ml' })
  @IsString()
  medication!: string;

  @ApiProperty({ example: 5 })
  @IsNumber() @Min(0)
  doseMl!: number;

  @ApiProperty({ example: 'Intramuscular' })
  @IsString()
  route!: string;

  @ApiProperty({ example: 5, description: 'Duración del tratamiento en días' })
  @IsNumber() @Min(1)
  durationDays!: number;

  @ApiProperty({ example: '2026-03-15' })
  @IsDateString()
  startDate!: string;

  @ApiProperty({ example: 3, required: false })
  @IsOptional() @IsNumber() @Min(0)
  milkWithholdDays?: number;

  @ApiProperty({ example: 28, required: false })
  @IsOptional() @IsNumber() @Min(0)
  meatWithholdDays?: number;

  @ApiProperty({ required: false })
  @IsOptional() @IsString()
  veterinarian?: string;

  @ApiProperty({ required: false })
  @IsOptional() @IsString()
  notes?: string;
}
