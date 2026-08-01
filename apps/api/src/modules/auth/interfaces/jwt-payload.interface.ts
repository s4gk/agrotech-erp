import { UserRole } from '@agrotech/shared';

export interface JwtPayload {
  sub: string;           // userId
  email: string;
  organizationId: string;
  role: UserRole;
  country?: string;      // país de la organización (para localización en cliente)
  jti?: string;          // nonce único (solo refresh token) para rotación segura
  iat?: number;
  exp?: number;
}
