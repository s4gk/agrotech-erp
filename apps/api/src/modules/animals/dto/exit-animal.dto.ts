import { IsEnum, IsOptional, IsString, IsDateString, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { AnimalExitReason } from '@prisma/client';

export class ExitAnimalDto {
  @ApiProperty({
    enum: AnimalExitReason,
    description: 'SALE = venta, DEATH = muerte, THEFT = hurto, CULL = descarte',
  })
  @IsEnum(AnimalExitReason)
  reason!: AnimalExitReason;

  @ApiPropertyOptional({ example: '2026-08-29', description: 'Cuándo salió; por defecto hoy' })
  @IsOptional() @IsDateString()
  exitDate?: string;

  @ApiPropertyOptional({ example: 'Vendido a Frigorífico del Norte' })
  @IsOptional() @IsString() @MaxLength(500)
  notes?: string;
}
