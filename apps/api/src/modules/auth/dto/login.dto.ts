import { IsEmail, IsString, IsOptional, MinLength, IsIn } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class LoginDto {
  @ApiProperty({ example: 'juan@finca.co' })
  @IsEmail()
  email!: string;

  @ApiProperty({ example: 'SecurePass123!' })
  @IsString()
  @MinLength(8)
  password!: string;

  @ApiProperty({ required: false, example: '123456', description: 'Código TOTP si el usuario tiene MFA activo' })
  @IsOptional()
  @IsString()
  mfaCode?: string;

  /**
   * Opt-in EXPLÍCITO de la app nativa (Capacitor) para recibir el refresh token
   * en el cuerpo en vez de en la cookie. Dentro de la WebView la cookie es de
   * otro origen (capacitor://localhost → servidor del cliente) y iOS la bloquea
   * (ITP). La app lo guarda en el Keychain/Keystore. Sin este campo el
   * comportamiento es el de siempre: cookie httpOnly y nada en el cuerpo.
   */
  @ApiProperty({ required: false, enum: ['native'], description: 'Solo la app nativa: recibir el refresh token en el cuerpo' })
  @IsOptional()
  @IsIn(['native'])
  client?: 'native';
}
