import { IsOptional, IsEnum, IsString, IsInt, Min, Max } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty } from '@nestjs/swagger';
import { AnimalSex } from '@agrotech/shared';

export class QueryAnimalsDto {
  @ApiProperty({ required: false, default: 1 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1)
  page?: number = 1;

  @ApiProperty({ required: false, default: 50 })
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(200)
  limit?: number = 50;

  @ApiProperty({ required: false })
  @IsOptional() @IsString()
  search?: string;

  @ApiProperty({ enum: AnimalSex, required: false })
  @IsOptional() @IsEnum(AnimalSex)
  sex?: AnimalSex;

  @ApiProperty({ required: false })
  @IsOptional() @IsString()
  status?: string;

  @ApiProperty({
    required: false,
    description:
      'UUID del potrero, o "SIN_POTRERO" para los animales que no están asignados a ninguno.',
  })
  @IsOptional() @IsString()
  paddockId?: string;
}
