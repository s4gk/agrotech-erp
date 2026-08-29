import { IsString, MinLength, MaxLength, Matches } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/**
 * Cambio de contraseña con la sesión ya abierta. Exige la actual: sin eso, un
 * teléfono desbloqueado y prestado un momento basta para quedarse con la cuenta.
 */
export class ChangePasswordDto {
  @ApiProperty({ example: 'MiClaveVieja1' })
  @IsString()
  @MinLength(1)
  @MaxLength(128)
  currentPassword!: string;

  @ApiProperty({ example: 'MiClaveNueva1' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  @Matches(/(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, {
    message: 'La contraseña debe incluir al menos una minúscula, una mayúscula y un dígito',
  })
  newPassword!: string;
}
