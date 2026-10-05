import { IsIn, IsString, MaxLength, MinLength } from 'class-validator';
import { ApiProperty } from '@nestjs/swagger';

export class RegistrarDispositivoDto {
  @ApiProperty({ description: 'Token de push: FCM en Android, APNs (hex) en iOS' })
  @IsString()
  // APNs: 64 caracteres hex; FCM: ~160. Los topes atajan basura sin rechazar
  // formatos futuros más largos.
  @MinLength(16)
  @MaxLength(4096)
  token!: string;

  @ApiProperty({ enum: ['ios', 'android'] })
  @IsIn(['ios', 'android'])
  platform!: 'ios' | 'android';
}
