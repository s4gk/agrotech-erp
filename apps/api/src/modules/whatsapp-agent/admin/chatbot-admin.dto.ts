import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

/** Envía un mensaje de prueba por WhatsApp a un número. */
export class SendTestDto {
  @IsString()
  @Matches(/^\+?[0-9\s-]{7,20}$/, { message: 'Teléfono en formato internacional, p.ej. +573001234567' })
  to!: string;

  /** Texto opcional; si falta, se usa un mensaje de prueba por defecto. */
  @IsOptional()
  @IsString()
  @MaxLength(1000)
  body?: string;
}
