import {
  Injectable,
  ConflictException,
  UnauthorizedException,
  ForbiddenException,
  BadRequestException,
  Inject,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as argon2 from 'argon2';
import * as crypto from 'crypto';
import * as QRCode from 'qrcode';
import Redis from 'ioredis';
import { PrismaService } from '../../prisma/prisma.service';
import { REDIS_CLIENT } from '../../config/redis.module';
import { EmailService } from '../email/email.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { JwtPayload } from './interfaces/jwt-payload.interface';
import { UserRole } from '@agrotech/shared';
import {
  generateMfaSecret,
  buildOtpauthUri,
  verifyTotp,
  encryptSecret,
  decryptSecret,
} from './mfa.util';

const REFRESH_TOKEN_TTL_DAYS = 7;
// El enlace de recuperación caduca pronto: ventana corta = menor superficie si se
// filtra el correo. Token de un solo uso (se borra de Redis al canjearse).
const PASSWORD_RESET_TTL_SECONDS = 30 * 60; // 30 minutos

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly email: EmailService,
  ) {}

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email } });
    if (existing) throw new ConflictException('Email already registered');

    const passwordHash = await this.hashPassword(dto.password);

    const user = await this.prisma.user.create({
      data: {
        email: dto.email,
        firstName: dto.firstName,
        lastName: dto.lastName,
        phone: dto.phone,
        passwordHash,
      },
    });

    return { id: user.id, email: user.email };
  }

  async login(dto: LoginDto, userAgent: string) {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
      // Login necesita el hash para verificar y el secreto MFA para el 2FA:
      // reactivamos los campos que el omit global oculta por defecto.
      omit: { passwordHash: false, mfaSecret: false },
      include: {
        organizations: {
          include: { organization: true },
          orderBy: { createdAt: 'asc' },
          take: 1,
        },
      },
    });

    if (!user) throw new UnauthorizedException('Invalid credentials');

    const valid = await argon2.verify(user.passwordHash, dto.password);
    if (!valid) throw new UnauthorizedException('Invalid credentials');

    // Segundo factor (solo si el usuario lo activó): aditivo, no afecta a los demás
    if (user.mfaEnabled) {
      if (!dto.mfaCode) {
        return { mfaRequired: true as const };
      }
      if (!user.mfaSecret || !verifyTotp(dto.mfaCode, decryptSecret(user.mfaSecret))) {
        throw new UnauthorizedException('Código de verificación inválido');
      }
    }

    // Primer login sin organización: devolver solo tokens de usuario
    const firstOrg = user.organizations[0];
    const organizationId = firstOrg?.organizationId ?? '';
    const role = (firstOrg?.role ?? UserRole.OWNER) as UserRole;

    const { accessToken, refreshToken } = await this.generateTokens(
      user.id,
      user.email,
      organizationId,
      role,
      firstOrg?.organization?.country ?? '',
    );

    await this.storeRefreshToken(user.id, refreshToken);

    return {
      accessToken,
      refreshToken,
      needsOnboarding: !firstOrg,
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
      },
      organizationId: firstOrg?.organizationId ?? null,
      country: firstOrg?.organization?.country ?? null,
      role,
    };
  }

  async refresh(rawRefreshToken: string) {
    let payload: JwtPayload;
    try {
      payload = this.jwt.verify<JwtPayload>(rawRefreshToken, {
        secret: this.config.getOrThrow('JWT_REFRESH_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Invalid refresh token');
    }

    // Verificar que el token no fue revocado en Redis
    const blacklisted = await this.redis.get(`rt:blacklist:${rawRefreshToken}`);
    if (blacklisted) throw new UnauthorizedException('Token revoked');

    // Verificar en BD
    const tokenHash = this.hashToken(rawRefreshToken);
    const stored = await this.prisma.refreshToken.findFirst({
      where: { userId: payload.sub, tokenHash, revokedAt: null },
    });
    if (!stored || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Refresh token expired or invalid');
    }

    // Re-validar la membresía VIGENTE: si al usuario lo sacaron de la organización,
    // el refresh debe fallar (no basta con que el token siga siendo válido). De
    // paso trae rol y país frescos en vez de los congelados en el token.
    let organizationId = payload.organizationId;
    let role = payload.role;
    let country = payload.country ?? '';
    if (organizationId) {
      const membership = await this.prisma.organizationUser.findFirst({
        where: { userId: payload.sub, organizationId },
        include: { organization: { select: { country: true } } },
      });
      if (!membership) {
        // Revocar el token y cortar la sesión.
        await this.prisma.refreshToken.update({
          where: { id: stored.id },
          data: { revokedAt: new Date() },
        });
        throw new UnauthorizedException('Membership revoked');
      }
      role = membership.role as UserRole;
      country = membership.organization?.country ?? '';
    }

    // Rotación ATÓMICA: solo gana quien revoca primero. Si otra petición ya lo
    // revocó (doble uso del mismo token), count===0 → 401, sin bifurcar la cadena.
    const revoked = await this.prisma.refreshToken.updateMany({
      where: { id: stored.id, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    if (revoked.count === 0) {
      throw new UnauthorizedException('Refresh token already used');
    }

    const { accessToken, refreshToken: newRefreshToken } = await this.generateTokens(
      payload.sub,
      payload.email,
      organizationId,
      role,
      country,
    );

    await this.storeRefreshToken(payload.sub, newRefreshToken);

    return { accessToken, refreshToken: newRefreshToken };
  }

  async logout(rawRefreshToken: string) {
    const tokenHash = this.hashToken(rawRefreshToken);
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    // Añadir a blacklist Redis por el TTL del refresh token
    await this.redis.setex(
      `rt:blacklist:${rawRefreshToken}`,
      REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60,
      '1',
    );
  }

  // ---- MFA (TOTP) ----

  async mfaStatus(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { mfaEnabled: true },
    });
    return { enabled: !!user?.mfaEnabled };
  }

  // Genera (o regenera) el secreto y devuelve QR. No activa MFA todavía.
  // Solo para roles privilegiados (Owner / capataz-administrador).
  async mfaSetup(userId: string, role: UserRole) {
    if (role !== UserRole.OWNER && role !== UserRole.FOREMAN) {
      throw new ForbiddenException('MFA disponible solo para Owner y Administrador.');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user) throw new UnauthorizedException();

    const secret = generateMfaSecret();
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaSecret: encryptSecret(secret), mfaEnabled: false },
    });

    const otpauthUri = buildOtpauthUri(user.email, secret);
    const qrDataUrl = await QRCode.toDataURL(otpauthUri);
    return { otpauthUri, qrDataUrl, secret };
  }

  // Verifica un código contra el secreto generado y activa MFA.
  async mfaEnable(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      omit: { mfaSecret: false }, // se necesita el secreto cifrado para verificar
    });
    if (!user?.mfaSecret) {
      throw new BadRequestException('Genera primero el secreto MFA (setup).');
    }
    if (!verifyTotp(code, decryptSecret(user.mfaSecret))) {
      throw new UnauthorizedException('Código de verificación inválido');
    }
    await this.prisma.user.update({ where: { id: userId }, data: { mfaEnabled: true } });
    return { enabled: true };
  }

  // Desactiva MFA (requiere un código válido) y borra el secreto.
  async mfaDisable(userId: string, code: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      omit: { mfaSecret: false }, // se necesita el secreto cifrado para verificar
    });
    if (!user?.mfaEnabled || !user.mfaSecret) return { enabled: false };
    if (!verifyTotp(code, decryptSecret(user.mfaSecret))) {
      throw new UnauthorizedException('Código de verificación inválido');
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { mfaEnabled: false, mfaSecret: null },
    });
    return { enabled: false };
  }

  // ---- Recuperación de contraseña ----

  // Paso 1: el usuario pide el enlace. SIEMPRE respondemos igual (haya o no cuenta)
  // para no filtrar qué correos existen (anti-enumeración). Si la cuenta existe y
  // está activa, generamos un token de un solo uso y lo enviamos por email.
  async forgotPassword(email: string): Promise<{ ok: true }> {
    const user = await this.prisma.user.findUnique({ where: { email } });
    if (user && user.isActive) {
      const rawToken = crypto.randomBytes(32).toString('hex');
      // Guardamos solo el HASH del token (si alguien lee Redis no puede usarlo).
      await this.redis.setex(
        `pwreset:${this.hashToken(rawToken)}`,
        PASSWORD_RESET_TTL_SECONDS,
        user.id,
      );

      const base = (this.config.get<string>('FRONTEND_URL') ?? '').replace(/\/$/, '');
      const link = `${base}/reset-password?token=${rawToken}`;
      await this.email.send({
        to: user.email,
        subject: 'Restablece tu contraseña — AgriTech ERP',
        html: this.email.renderAlertEmail({
          title: 'Restablece tu contraseña',
          message:
            `Hola ${user.firstName}, recibimos una solicitud para restablecer tu contraseña. ` +
            `Haz clic en el botón para crear una nueva. El enlace caduca en 30 minutos. ` +
            `Si no fuiste tú, ignora este correo.`,
          severity: 'INFO',
          link,
        }),
      });
    }
    return { ok: true };
  }

  // Paso 2: canjea el token por una nueva contraseña. Token de un solo uso (lo
  // borramos al consumirlo) y revoca TODAS las sesiones activas del usuario.
  async resetPassword(rawToken: string, newPassword: string): Promise<{ ok: true }> {
    const key = `pwreset:${this.hashToken(rawToken)}`;
    const userId = await this.redis.get(key);
    if (!userId) {
      throw new BadRequestException('El enlace es inválido o ya expiró.');
    }
    // Consumir el token primero (atómico) para que no se pueda reusar.
    await this.redis.del(key);

    const passwordHash = await this.hashPassword(newPassword);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });

    // Cambiar la contraseña cierra todas las sesiones: revoca los refresh tokens.
    await this.prisma.refreshToken.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { ok: true };
  }

  // ─── Perfil del usuario ────────────────────────────────────────────────────

  /** La ficha propia. Nunca devuelve passwordHash ni mfaSecret. */
  async me(userId: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        mfaEnabled: true,
      },
    });
    if (!user) throw new UnauthorizedException('Usuario no encontrado');
    return user;
  }

  /**
   * Actualiza nombre y teléfono. El correo no se toca aquí: es la llave de la
   * cuenta y del enlace de recuperación (ver UpdateProfileDto).
   */
  async updateProfile(
    userId: string,
    dto: { firstName?: string; lastName?: string; phone?: string | null },
  ) {
    const data: { firstName?: string; lastName?: string; phone?: string | null } = {};
    if (dto.firstName !== undefined) data.firstName = dto.firstName.trim();
    if (dto.lastName !== undefined) data.lastName = dto.lastName.trim();
    // Cadena vacía = "quítamelo". El DTO la deja pasar justo para esto.
    if (dto.phone !== undefined) data.phone = dto.phone === '' ? null : dto.phone;

    if (Object.keys(data).length === 0) return this.me(userId);

    const user = await this.prisma.user.update({
      where: { id: userId },
      data,
      select: {
        id: true,
        email: true,
        firstName: true,
        lastName: true,
        phone: true,
        mfaEnabled: true,
      },
    });
    return user;
  }

  /**
   * Cambio de contraseña con la sesión abierta.
   *
   * A diferencia de `resetPassword`, aquí NO se revocan todas las sesiones: el
   * usuario acaba de demostrar que sabe la contraseña vieja, y echarlo de su
   * propio teléfono a mitad de un ordeño sin sincronizar sería peor que el
   * riesgo que evita. Las otras sesiones se cierran desde Seguridad.
   */
  async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true },
    });
    if (!user) throw new UnauthorizedException('Usuario no encontrado');

    const valid = await argon2.verify(user.passwordHash, currentPassword);
    if (!valid) throw new UnauthorizedException('La contraseña actual no es correcta.');
    if (currentPassword === newPassword) {
      throw new BadRequestException('La contraseña nueva tiene que ser distinta de la actual.');
    }

    const passwordHash = await this.hashPassword(newPassword);
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    return { ok: true as const };
  }

  private hashPassword(password: string): Promise<string> {
    return argon2.hash(password, {
      type: argon2.argon2id,
      memoryCost: 65536,
      timeCost: 3,
      parallelism: 4,
    });
  }

  private async generateTokens(
    userId: string,
    email: string,
    organizationId: string,
    role: UserRole,
    country = '',
  ) {
    const base: JwtPayload = { sub: userId, email, organizationId, role, country };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwt.signAsync(base, {
        secret: this.config.getOrThrow('JWT_ACCESS_SECRET'),
        expiresIn: this.config.get('JWT_ACCESS_EXPIRES_IN') ?? '15m',
      }),
      // jti único: evita que dos refresh emitidos en el mismo segundo produzcan
      // un token byte-idéntico (rotación frágil) y permite revocación precisa.
      this.jwt.signAsync(
        { ...base, jti: crypto.randomUUID() },
        {
          secret: this.config.getOrThrow('JWT_REFRESH_SECRET'),
          expiresIn: this.config.get('JWT_REFRESH_EXPIRES_IN') ?? '7d',
        },
      ),
    ]);

    return { accessToken, refreshToken };
  }

  private async storeRefreshToken(userId: string, rawToken: string) {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + REFRESH_TOKEN_TTL_DAYS);

    await this.prisma.refreshToken.create({
      data: { userId, tokenHash: this.hashToken(rawToken), expiresAt },
    });
  }

  private hashToken(token: string): string {
    return crypto.createHash('sha256').update(token).digest('hex');
  }
}
