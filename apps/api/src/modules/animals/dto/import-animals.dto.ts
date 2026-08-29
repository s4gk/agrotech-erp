import { IsString, IsOptional, IsBoolean, IsEnum, MaxLength } from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export enum ImportFormat {
  CSV = 'CSV',
  XLSX = 'XLSX',
}

export class ImportAnimalsDto {
  @ApiProperty({
    description:
      'Contenido del archivo. CSV: el texto tal cual. XLSX: el binario en base64 (con o sin prefijo data:).',
  })
  @IsString()
  content!: string;

  @ApiPropertyOptional({ description: 'Nombre del archivo; de él se deduce el formato si no se manda' })
  @IsOptional() @IsString() @MaxLength(255)
  filename?: string;

  @ApiPropertyOptional({ enum: ImportFormat })
  @IsOptional() @IsEnum(ImportFormat)
  format?: ImportFormat;

  @ApiPropertyOptional({
    default: false,
    description:
      'false (por defecto) = solo devuelve el resumen sin tocar nada. true = crea los animales válidos.',
  })
  @IsOptional() @IsBoolean()
  confirm?: boolean;
}
