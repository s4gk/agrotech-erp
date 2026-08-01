import { authenticator } from 'otplib';
import * as crypto from 'crypto';

const ISSUER = 'AgriTech ERP';

// Tolerancia de ±1 paso (30s) para desfase de reloj del dispositivo.
authenticator.options = { window: 1 };

// Clave de cifrado derivada del secreto JWT existente (no requiere env nueva).
// SIN fallback: si falta el secreto, fallar en vez de cifrar con una clave pública
// conocida (eso anularía el segundo factor). El env está validado al boot.
function encKey(): Buffer {
  const base = process.env.MFA_ENC_KEY || process.env.JWT_ACCESS_SECRET;
  if (!base) throw new Error('MFA_ENC_KEY/JWT_ACCESS_SECRET requerido para cifrar secretos MFA');
  return crypto.scryptSync(base, 'agrotech-mfa-salt', 32);
}

// Cifra el secreto TOTP en reposo (AES-256-GCM): iv:tag:ciphertext (hex).
export function encryptSecret(secret: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encKey(), iv);
  const enc = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${tag.toString('hex')}:${enc.toString('hex')}`;
}

export function decryptSecret(payload: string): string {
  const [ivHex, tagHex, dataHex] = payload.split(':');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encKey(), Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  return Buffer.concat([decipher.update(Buffer.from(dataHex, 'hex')), decipher.final()]).toString('utf8');
}

export function generateMfaSecret(): string {
  return authenticator.generateSecret();
}

export function buildOtpauthUri(email: string, secret: string): string {
  return authenticator.keyuri(email, ISSUER, secret);
}

export function verifyTotp(token: string, secret: string): boolean {
  try {
    return authenticator.verify({ token, secret });
  } catch {
    return false;
  }
}
