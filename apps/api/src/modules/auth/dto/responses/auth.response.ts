import { ApiProperty } from '@nestjs/swagger';
import { UserRole } from '@prisma/client';

/**
 * DTOs de respuesta (contrato Swagger) del módulo Auth. Modelan las formas
 * exactas que devuelve AuthService en cada endpoint. NO incluyen campos sensibles
 * (passwordHash, mfaSecret). NO alteran el runtime; solo documentan /api/docs.
 */

// ─── Objeto user embebido en la respuesta de login ──────────────────────────

export class AuthUserDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  firstName!: string;

  @ApiProperty()
  lastName!: string;
}

// ─── POST /auth/register ─────────────────────────────────────────────────────

export class RegisterResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  email!: string;
}

// ─── POST /auth/login (rama éxito) ──────────────────────────────────────────

export class LoginResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty()
  needsOnboarding!: boolean;

  @ApiProperty({ type: () => AuthUserDto })
  user!: AuthUserDto;

  @ApiProperty({ required: false, nullable: true, format: 'uuid' })
  organizationId?: string | null;

  @ApiProperty({ required: false, nullable: true })
  country?: string | null;

  @ApiProperty({ enum: UserRole })
  role!: UserRole;

  @ApiProperty({ required: false, description: 'Solo si el login pidió client=native; la web lo recibe en la cookie' })
  refreshToken?: string;
}

// ─── POST /auth/refresh ──────────────────────────────────────────────────────

export class RefreshResponseDto {
  @ApiProperty()
  accessToken!: string;

  @ApiProperty({ required: false, description: 'El refresh rotado, solo si el token llegó en el cuerpo (app nativa)' })
  refreshToken?: string;
}

// ─── GET /auth/mfa/status ────────────────────────────────────────────────────

export class MfaStatusResponseDto {
  @ApiProperty()
  enabled!: boolean;
}

// ─── POST /auth/mfa/setup ────────────────────────────────────────────────────

export class MfaSetupResponseDto {
  @ApiProperty()
  otpauthUri!: string;

  @ApiProperty({ description: 'QR code como data URL base64 PNG' })
  qrDataUrl!: string;

  @ApiProperty({ description: 'Secreto TOTP en texto plano (mostrar una vez)' })
  secret!: string;
}

// ─── POST /auth/mfa/enable y /auth/mfa/disable ──────────────────────────────

export class MfaToggleResponseDto {
  @ApiProperty()
  enabled!: boolean;
}

// ─── POST /auth/password/forgot y /auth/password/reset ──────────────────────

export class OkResponseDto {
  @ApiProperty({ example: true })
  ok!: true;
}

// ─── GET /auth/me y PATCH /auth/profile ─────────────────────────────────────

export class ProfileResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty()
  email!: string;

  @ApiProperty()
  firstName!: string;

  @ApiProperty()
  lastName!: string;

  @ApiProperty({ required: false, nullable: true })
  phone!: string | null;

  @ApiProperty()
  mfaEnabled!: boolean;
}
