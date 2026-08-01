import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../../prisma/prisma.service';

const DAY_MS = 24 * 60 * 60 * 1000;

@Injectable()
export class RfidAnalyticsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Lecturas por día (últimos N días). */
  async readsPerDay(organizationId: string, days = 30) {
    const since = new Date(Date.now() - days * DAY_MS);
    const rows = await this.prisma.$queryRawUnsafe<{ day: string; count: bigint }[]>(
      `SELECT to_char(date_trunc('day', occurred_at),'YYYY-MM-DD') AS day, count(*)::bigint AS count
       FROM rfid_read_events WHERE organization_id = $1::uuid AND occurred_at >= $2
       GROUP BY 1 ORDER BY 1`,
      organizationId,
      since,
    );
    return rows.map((r) => ({ day: r.day, count: Number(r.count) }));
  }

  /** Lecturas por lector. */
  async readsPerReader(organizationId: string, days = 30) {
    const since = new Date(Date.now() - days * DAY_MS);
    const grouped = await this.prisma.rfidReadEvent.groupBy({
      by: ['readerId'],
      where: { organizationId, occurredAt: { gte: since } },
      _count: { _all: true },
    });
    const readers = await this.prisma.rfidReader.findMany({
      where: { organizationId },
      select: { id: true, name: true, status: true },
    });
    const nameOf = new Map(readers.map((r) => [r.id, r]));
    return grouped
      .map((g) => ({
        readerId: g.readerId,
        readerName: g.readerId ? nameOf.get(g.readerId)?.name ?? '—' : 'Sin lector',
        status: g.readerId ? nameOf.get(g.readerId)?.status : null,
        count: g._count._all,
      }))
      .sort((a, b) => b.count - a.count);
  }

  /** Animales más detectados. */
  async mostDetected(organizationId: string, days = 30, limit = 20) {
    const since = new Date(Date.now() - days * DAY_MS);
    const grouped = await this.prisma.rfidReadEvent.groupBy({
      by: ['animalId'],
      where: { organizationId, occurredAt: { gte: since }, animalId: { not: null } },
      _count: { _all: true },
    });
    const top = grouped.sort((a, b) => b._count._all - a._count._all).slice(0, limit);
    const animals = await this.prisma.animal.findMany({
      where: { id: { in: top.map((t) => t.animalId!).filter(Boolean) } },
      select: { id: true, name: true, officialTag: true },
    });
    const nameOf = new Map(animals.map((a) => [a.id, a]));
    return top.map((t) => ({
      animalId: t.animalId,
      label: nameOf.get(t.animalId!)?.name ?? nameOf.get(t.animalId!)?.officialTag ?? t.animalId,
      reads: t._count._all,
    }));
  }

  /** Animales desaparecidos: activos sin lectura en N días (en orgs con lectores). */
  async missingAnimals(organizationId: string, days = 14) {
    const cutoff = new Date(Date.now() - days * DAY_MS);
    const rows = await this.prisma.$queryRawUnsafe<{ animal_id: string; last_seen: Date | null }[]>(
      `SELECT a.id AS animal_id, MAX(r.occurred_at) AS last_seen
       FROM animals a
       LEFT JOIN rfid_read_events r ON r.animal_id = a.id
       WHERE a.organization_id = $1::uuid AND a.is_active = true
       GROUP BY a.id
       HAVING MAX(r.occurred_at) IS NULL OR MAX(r.occurred_at) < $2
       LIMIT 500`,
      organizationId,
      cutoff,
    );
    return rows.map((r) => ({ animalId: r.animal_id, lastSeen: r.last_seen }));
  }

  /** Resumen general del módulo. */
  async summary(organizationId: string) {
    const [tags, readers, online, openAlerts, reads24h] = await Promise.all([
      this.prisma.rfidTag.count({ where: { organizationId, status: 'ACTIVE' } }),
      this.prisma.rfidReader.count({ where: { organizationId, isActive: true } }),
      this.prisma.rfidReader.count({ where: { organizationId, status: 'ONLINE' } }),
      this.prisma.rfidAlert.count({ where: { organizationId, resolvedAt: null } }),
      this.prisma.rfidReadEvent.count({
        where: { organizationId, occurredAt: { gte: new Date(Date.now() - DAY_MS) } },
      }),
    ]);
    return { activeTags: tags, readers, readersOnline: online, openAlerts, reads24h };
  }
}
