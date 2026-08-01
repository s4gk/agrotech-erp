import { Injectable, Logger } from '@nestjs/common';
import { UserRole } from '@agrotech/shared';
import { PrismaService } from '../../prisma/prisma.service';
import { ResolvedIdentity } from './dto/agent-intent';

/** El remitente no está registrado o está inactivo: no se procesa ni se responde. */
export class UnknownSenderError extends Error {
  constructor(public readonly phone: string) {
    super(`Remitente no autorizado: ${phone}`);
    this.name = 'UnknownSenderError';
  }
}

/**
 * Autenticación "zero-click": resuelve el número de WhatsApp entrante a una
 * identidad del sistema (User u Worker) y, sobre todo, a un organizationId.
 * A partir de aquí TODO el flujo queda acotado a ese tenant.
 *
 * Estrategia de matching: los teléfonos se guardan en texto libre (con/sin
 * "+57", con espacios). Normalizamos a sólo dígitos y comparamos por los
 * últimos 10 (número nacional colombiano) para ser robustos a los prefijos.
 */
@Injectable()
export class IdentityResolverService {
  private readonly logger = new Logger(IdentityResolverService.name);

  constructor(private readonly prisma: PrismaService) {}

  async resolve(twilioFrom: string): Promise<ResolvedIdentity> {
    const phone = this.normalizeE164(twilioFrom);
    const last10 = phone.replace(/\D/g, '').slice(-10);

    // 1) ¿Es un User con membresía activa en alguna organización?
    const user = await this.findUserByPhone(last10);
    if (user) return user;

    // 2) ¿Es un Worker (trabajador de campo) activo?
    const worker = await this.findWorkerByPhone(last10);
    if (worker) return worker;

    this.logger.warn(`Sin identidad para ${phone}; se ignora el mensaje.`);
    throw new UnknownSenderError(phone);
  }

  private async findUserByPhone(last10: string): Promise<ResolvedIdentity | null> {
    // No podemos filtrar por sufijo en SQL sin una columna normalizada, así que
    // traemos candidatos por `endsWith` (índice no ayuda, pero el universo de
    // usuarios con teléfono es pequeño) y confirmamos en memoria.
    const candidates = await this.prisma.user.findMany({
      where: { isActive: true, phone: { not: null, endsWith: last10 } },
      include: { organizations: { take: 1, orderBy: { createdAt: 'asc' } } },
    });

    const match = candidates.find((u) => this.digits(u.phone).endsWith(last10));
    const membership = match?.organizations[0];
    if (!match || !membership) return null;

    return {
      organizationId: membership.organizationId,
      actorId: match.id,
      actorType: 'USER',
      displayName: `${match.firstName} ${match.lastName}`.trim(),
      phone: `+${this.digits(match.phone)}`,
      farmId: null,
      // Rol RBAC real del miembro en la organización (OrganizationUser.role).
      // Prisma y @agrotech/shared declaran UserRole por separado (mismos valores
      // string); convertimos entre ambos enums nominales.
      role: membership.role as unknown as UserRole,
    };
  }

  private async findWorkerByPhone(last10: string): Promise<ResolvedIdentity | null> {
    const candidates = await this.prisma.worker.findMany({
      where: { isActive: true, phone: { not: null, endsWith: last10 } },
    });

    const match = candidates.find((w) => this.digits(w.phone).endsWith(last10));
    if (!match) return null;

    return {
      organizationId: match.organizationId,
      actorId: match.id,
      actorType: 'WORKER',
      displayName: match.fullName,
      phone: `+${this.digits(match.phone)}`,
      farmId: match.farmId ?? null,
      // Un trabajador de campo es, a efectos de RBAC del bot, un WORKER.
      role: UserRole.WORKER,
    };
  }

  /** "whatsapp:+57 300 123 4567" → "+573001234567" */
  private normalizeE164(raw: string): string {
    const digits = raw.replace(/^whatsapp:/i, '').replace(/\D/g, '');
    return `+${digits}`;
  }

  private digits(value: string | null): string {
    return (value ?? '').replace(/\D/g, '');
  }
}
