import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

/**
 * Foto del animal, mandada como data URL desde la cámara del teléfono.
 *
 * Data URL y no multipart porque el frontend ya reduce la imagen en un canvas
 * antes de mandarla (la foto de una cámara de 12 MP no tiene por qué ocupar
 * 4 MB en el disco de la finca) y porque es el mismo camino que ya recorren las
 * fotos de peritajes: un solo `StorageService` que sabe escribirlas.
 *
 * El tope de 8 MB de texto son ~6 MB de imagen: de sobra para una foto reducida
 * y poco para que alguien suba un video por error.
 */
export class AddAnimalPhotoDto {
  @ApiProperty({
    example: 'data:image/jpeg;base64,/9j/4AAQSkZJRg…',
    description: 'Imagen en data URL (image/jpeg, image/png o image/webp)',
  })
  @IsString()
  @MinLength(32)
  @MaxLength(8 * 1024 * 1024)
  dataUrl!: string;

  @ApiPropertyOptional({
    default: true,
    description: 'Si es la foto principal del animal. Por defecto sí: la última que se toma manda.',
  })
  @IsOptional()
  @IsBoolean()
  isPrimary?: boolean;
}
