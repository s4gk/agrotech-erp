import { IsEmail, IsString, IsOptional, MinLength } from 'class-validator';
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
}
