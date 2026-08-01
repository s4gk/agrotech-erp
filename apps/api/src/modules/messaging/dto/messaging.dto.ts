import { IsIn, IsString, MaxLength, Matches } from 'class-validator';

export class SendMessageDto {
  @IsIn(['WHATSAPP', 'SMS'])
  channel!: 'WHATSAPP' | 'SMS';

  @IsString()
  @Matches(/^\+?[0-9]{7,15}$/, { message: 'Teléfono en formato internacional, p.ej. +573001234567' })
  to!: string;

  @IsString()
  @MaxLength(1000)
  body!: string;
}
