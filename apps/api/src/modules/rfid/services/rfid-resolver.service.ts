import { Inject, Injectable } from '@nestjs/common';
import type Redis from 'ioredis';
import { PrismaService } from '../../../prisma/prisma.service';
import { REDIS_CLIENT } from '../../../config/redis.module';

export interface ResolvedIdentity {
  tagId: string | null;
  animalId: string | null;
  farmId: string | null;
  known: boolean; // existe el tag
  assigned: boolean; // tiene asignación vigente
}

const TTL = 3600; // 1h

/**
 * Resuelve EPC → animal con caché read-through en Redis. Es el camino caliente del
 * escaneo: en cache-hit no toca Postgres. Se invalida al asignar/remover tags.
 */
@Injectable()
export class RfidResolverService {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
  ) {}

  private key(organizationId: string, epc: string) {
    return `rfid:epc:${organizationId}:${epc}`;
  }

  async resolve(organizationId: string, epc: string, atTime?: Date): Promise<ResolvedIdentity> {
    // Punto-en-el-tiempo (sync offline desordenado) no usa caché.
    if (!atTime) {
      const cached = await this.redis.get(this.key(organizationId, epc)).catch(() => null);
      if (cached) return JSON.parse(cached);
    }

    const tag = await this.prisma.rfidTag.findFirst({
      where: { organizationId, epc },
      select: { id: true },
    });
    if (!tag) {
      const miss: ResolvedIdentity = { tagId: null, animalId: null, farmId: null, known: false, assigned: false };
      return miss;
    }

    // Asignación vigente (en el instante atTime, o la activa ahora)
    const assignment = await this.prisma.rfidAssignment.findFirst({
      where: {
        tagId: tag.id,
        organizationId,
        assignedAt: atTime ? { lte: atTime } : undefined,
        OR: atTime
          ? [{ removedAt: null }, { removedAt: { gt: atTime } }]
          : [{ removedAt: null }],
      },
      orderBy: { assignedAt: 'desc' },
      include: { animal: { select: { id: true, farmId: true } } },
    });

    const result: ResolvedIdentity = {
      tagId: tag.id,
      animalId: assignment?.animal.id ?? null,
      farmId: assignment?.animal.farmId ?? null,
      known: true,
      assigned: !!assignment,
    };

    if (!atTime) {
      await this.redis
        .set(this.key(organizationId, epc), JSON.stringify(result), 'EX', TTL)
        .catch(() => undefined);
    }
    return result;
  }

  async invalidate(organizationId: string, epc: string) {
    await this.redis.del(this.key(organizationId, epc)).catch(() => undefined);
  }

  /** Antirrebote de lectores fijos: true si la lectura debe descartarse (duplicado en ventana). */
  async isDebounced(readerId: string, epc: string, seconds: number): Promise<boolean> {
    if (seconds <= 0) return false;
    const k = `rfid:debounce:${readerId}:${epc}`;
    const set = await this.redis.set(k, '1', 'EX', seconds, 'NX').catch(() => 'OK');
    return set === null; // NX falló → ya existía → duplicado
  }
}
