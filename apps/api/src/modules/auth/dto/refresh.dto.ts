import { IsOptional, IsString, MaxLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

/**
 * Cuerpo de /auth/refresh y /auth/logout.
 *
 * La web manda `{}` y el token viaja en la cookie httpOnly. La app nativa no
 * tiene cookie fiable (ver LoginDto.client) y manda aquí el refresh token que
 * guarda en el almacenamiento seguro del teléfono.
 */
export class RefreshDto {
  @ApiProperty({ required: false, description: 'Solo la app nativa: el refresh token guardado en el dispositivo' })
  @IsOptional()
  @IsString()
  // Un JWT nuestro mide ~400 bytes; el tope evita que alguien nos haga
  // verificar firmas de megas.
  @MaxLength(4096)
  refreshToken?: string;
}
