import { IsIn, IsString, IsUUID, Matches } from 'class-validator';

/** Asigna el teléfono de WhatsApp de una persona. El teléfono es OBLIGATORIO. */
export class SetPhoneDto {
  @IsIn(['USER', 'WORKER'])
  actorType!: 'USER' | 'WORKER';

  @IsUUID()
  actorId!: string;

  @IsString()
  @Matches(/^\+?[0-9\s-]{7,20}$/, {
    message: 'El teléfono es obligatorio y debe ir en formato internacional, p.ej. +573001234567',
  })
  phone!: string;
}
