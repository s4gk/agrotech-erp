import { IsString, MaxLength, IsOptional, IsEnum, IsNumber, Min } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';
import { FarmType } from '@agrotech/shared';

export class CreateFarmDto {
  @ApiProperty({ example: 'La Esperanza' })
  @IsString()
  @MaxLength(200)
  name!: string;

  @ApiProperty({ example: 'Vereda El Pedregal', required: false })
  @IsOptional()
  @IsString()
  location?: string;

  @ApiProperty({ example: 'Montería', required: false })
  @IsOptional()
  @IsString()
  municipality?: string;

  @ApiProperty({ example: 'Córdoba', required: false })
  @IsOptional()
  @IsString()
  department?: string;

  @ApiProperty({ example: 250.5, required: false })
  @IsOptional()
  @IsNumber()
  @Min(0)
  hectares?: number;

  @ApiProperty({ enum: FarmType, default: FarmType.DUAL_PURPOSE })
  @IsOptional()
  @IsEnum(FarmType)
  farmType?: FarmType;
}
