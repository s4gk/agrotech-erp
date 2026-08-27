import { Injectable, Logger } from '@nestjs/common';
import { AuditChannel, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';

/** Campos que NUNCA deben quedar escritos en el rastro. */
const REDACTED_KEYS = [
  'password',
  'passwordhash',
  'newpassword',
  'currentpassword',
  'token',
  'accesstoken',
  'refreshtoken',
  'authorization',
  'secret',
  'mfasecret',
  'apikey',
];

export interface AuditInput {
  organizationId: string;
  action: string;
  actorId?: string | null;
  actorType?: string | null;
  actorName?: string | null;
  channel?: AuditChannel;
  entity?: string | null;
  entityId?: string | null;
  summary?: string | null;
  before?: unknown;
  after?: unknown;
  ip?: string | null;
  userAgent?: string | null;
}

/**
 * Rastro de auditoría.
 *
 * Dos reglas que no se negocian:
 *
 * 1. **Nunca rompe la operación.** Si el insert falla, se registra en el log del
 *    proceso y se sigue. Una caída del rastro no puede tumbar una venta; el
 *    remedio sería peor que la enfermedad.
 * 2. **Redacta antes de escribir.** Los diffs se guardan tal cual llegan, y por
 *    ahí es por donde se cuela una contraseña o un token en texto plano a una
 *    tabla que además es inmutable — es decir, imposible de limpiar después.
 */
@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(private readonly prisma: PrismaService) {}

  async record(input: AuditInput): Promise<void> {
    try {
      await this.prisma.auditLog.create({
        data: {
          organizationId: input.organizationId,
          actorId: input.actorId ?? null,
          actorType: input.actorType ?? null,
          actorName: input.actorName ?? null,
          channel: input.channel ?? AuditChannel.WEB,
          action: input.action,
          entity: input.entity ?? null,
          entityId: input.entityId ?? null,
          summary: input.summary?.slice(0, 2000) ?? null,
          before: this.redact(input.before),
          after: this.redact(input.after),
          ip: input.ip ?? null,
          userAgent: input.userAgent?.slice(0, 500) ?? null,
        },
      });
    } catch (err) {
      this.logger.error(
        `No se pudo registrar auditoría de "${input.action}": ${(err as Error).message}`,
      );
    }
  }

  /** Elimina credenciales de cualquier profundidad antes de persistir. */
  private redact(value: unknown): Prisma.InputJsonValue | undefined {
    if (value === null || value === undefined) return undefined;
    const walk = (v: unknown, depth: number): unknown => {
      if (depth > 6) return '[…]';
      if (Array.isArray(v)) return v.slice(0, 50).map((x) => walk(x, depth + 1));
      if (v && typeof v === 'object') {
        const out: Record<string, unknown> = {};
        for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
          out[k] = REDACTED_KEYS.includes(k.toLowerCase()) ? '[REDACTADO]' : walk(val, depth + 1);
        }
        return out;
      }
      return v;
    };
    return walk(value, 0) as Prisma.InputJsonValue;
  }

  /** Consulta paginada para la vista de administración. */
  async list(
    organizationId: string,
    params: {
      action?: string;
      entity?: string;
      entityId?: string;
      actorId?: string;
      channel?: AuditChannel;
      from?: string;
      to?: string;
      skip?: number;
      take?: number;
    } = {},
  ) {
    const where: Prisma.AuditLogWhereInput = {
      organizationId,
      ...(params.action ? { action: { startsWith: params.action } } : {}),
      ...(params.entity ? { entity: params.entity } : {}),
      ...(params.entityId ? { entityId: params.entityId } : {}),
      ...(params.actorId ? { actorId: params.actorId } : {}),
      ...(params.channel ? { channel: params.channel } : {}),
      ...(params.from || params.to
        ? {
            createdAt: {
              ...(params.from ? { gte: new Date(params.from) } : {}),
              ...(params.to ? { lte: new Date(params.to) } : {}),
            },
          }
        : {}),
    };
    const take = Math.min(Math.max(params.take ?? 50, 1), 200);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.auditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: params.skip ?? 0,
        take,
      }),
      this.prisma.auditLog.count({ where }),
    ]);
    return { data, total };
  }
}
