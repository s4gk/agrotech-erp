import {
  ArrayMaxSize, IsArray, IsDateString, IsInt, IsOptional, IsString, IsUUID, Matches, MaxLength, Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** Un potrero grande no pasa de unos cientos; el tope evita cuerpos absurdos. */
const MAX_IDS = 5000;

/**
 * Conteo de un potrero o lote hecho con el lector (modo «Inventario» del
 * teléfono). Las listas son las que el teléfono calculó con lo descargado: el
 * servidor las guarda tal cual (solo quita ids ajenos a la organización).
 */
export class CreateInventoryCountDto {
  @ApiPropertyOptional({
    description:
      'Id generado en el teléfono. Si ya existe un conteo con ese id es un reintento ' +
      'de la cola offline y se devuelve el guardado en vez de duplicarlo.',
  })
  @IsOptional() @IsUUID() id?: string;

  @ApiProperty() @IsUUID() farmId!: string;
  @ApiPropertyOptional({ description: 'Potrero contado (o batchId, uno de los dos).' })
  @IsOptional() @IsUUID() paddockId?: string;
  @ApiPropertyOptional({ description: 'Lote contado (o paddockId, uno de los dos).' })
  @IsOptional() @IsUUID() batchId?: string;

  @ApiProperty() @IsInt() @Min(0) expectedCount!: number;

  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(MAX_IDS) @IsUUID('all', { each: true })
  presentAnimalIds!: string[];
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(MAX_IDS) @IsUUID('all', { each: true })
  missingAnimalIds!: string[];
  @ApiProperty({ type: [String] }) @IsArray() @ArrayMaxSize(MAX_IDS) @IsUUID('all', { each: true })
  extraAnimalIds!: string[];
  @ApiPropertyOptional({ type: [String] }) @IsOptional() @IsArray() @ArrayMaxSize(MAX_IDS) @IsUUID('all', { each: true })
  manualAnimalIds?: string[];

  @ApiProperty({ type: [String], example: ['170000000000999'] })
  @IsArray() @ArrayMaxSize(MAX_IDS) @IsString({ each: true }) @Matches(/^\d{1,32}$/, { each: true })
  unknownEpcs!: string[];

  @ApiProperty() @IsDateString() startedAt!: string;
  @ApiProperty() @IsDateString() finishedAt!: string;
  @ApiPropertyOptional() @IsOptional() @IsString() @MaxLength(1000) notes?: string;
}
