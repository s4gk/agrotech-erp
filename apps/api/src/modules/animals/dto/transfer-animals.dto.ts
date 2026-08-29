import { IsUUID, IsOptional, IsArray, ArrayNotEmpty, ArrayMaxSize, IsString, IsDateString, MaxLength, ValidateIf } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class TransferAnimalsDto {
  @ApiProperty({ type: [String], description: 'Animales a trasladar (uno o muchos)' })
  @IsArray() @ArrayNotEmpty() @ArrayMaxSize(500) @IsUUID('4', { each: true })
  animalIds!: string[];

  @ApiPropertyOptional({
    description: 'Potrero destino. null = sacar del potrero sin asignar otro (p.ej. va al corral).',
  })
  @ValidateIf((o) => o.toPaddockId !== null)
  @IsOptional() @IsUUID()
  toPaddockId?: string | null;

  @ApiPropertyOptional({ example: '2026-08-29', description: 'Cuándo se movió; por defecto ahora' })
  @IsOptional() @IsDateString()
  movedAt?: string;

  @ApiPropertyOptional({ example: 'Rotación de pastoreo' })
  @IsOptional() @IsString() @MaxLength(255)
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(500)
  notes?: string;
}

/** Traslado de un solo animal: el id va en la URL, no en el cuerpo. */
export class TransferOneAnimalDto {
  @ApiPropertyOptional({ description: 'Potrero destino. null = sacarlo del potrero.' })
  @ValidateIf((o) => o.toPaddockId !== null)
  @IsOptional() @IsUUID()
  toPaddockId?: string | null;

  @ApiPropertyOptional({ example: '2026-08-29' })
  @IsOptional() @IsDateString()
  movedAt?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(255)
  reason?: string;

  @ApiPropertyOptional()
  @IsOptional() @IsString() @MaxLength(500)
  notes?: string;
}
