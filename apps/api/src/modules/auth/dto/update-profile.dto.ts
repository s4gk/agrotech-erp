import { IsString, IsOptional, MaxLength, MinLength, Matches, ValidateIf } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/**
 * Lo que el propio usuario puede cambiar de su ficha: cómo se llama y por dónde
 * lo llaman. El correo NO está aquí a propósito: es la llave de la cuenta y del
 * enlace de recuperación, y cambiarlo sin verificar el nuevo buzón deja la
 * cuenta sin puerta de rescate.
 */
export class UpdateProfileDto {
  @ApiProperty({ example: 'Juan', required: false })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  firstName?: string;

  @ApiProperty({ example: 'García', required: false })
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  lastName?: string;

  /**
   * Se acepta la cadena vacía para poder borrar el teléfono: sin ella la única
   * forma de quitarlo sería dejar un dato falso.
   */
  @ApiProperty({ example: '+573001234567', required: false, nullable: true })
  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== '')
  @IsString()
  @MaxLength(30)
  @Matches(/^[+]?[\d\s().-]{6,30}$/, {
    message: 'El teléfono solo puede llevar dígitos, espacios y los signos + ( ) - .',
  })
  phone?: string | null;
}
