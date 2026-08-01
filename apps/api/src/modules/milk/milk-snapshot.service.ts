import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';
import { LactationStatus, FemaleAnimalStatus } from '@agrotech/shared';

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Snapshot nocturno de KPIs lecheros. Escribe en FarmKpiSnapshot.data.milk para
 * alimentar el BI (tendencia mensual/anual) sin requerir migración de columnas.
 * Corre a las 03:00, después del snapshot general de analytics (02:00).
 */
@Injectable()
export class MilkSnapshotService {
  private readonly logger = new Logger(MilkSnapshotService.name);

  constructor(private readonly prisma: PrismaService) {}

  @Cron('0 3 * * *', { name: 'milk-snapshot' })
  async nightly() {
    this.logger.log('Snapshot nocturno de KPIs lecheros...');
    const res = await this.snapshotAll();
    this.logger.log(`Snapshot lechero: ${res.farms} fincas.`);
  }

  /** KPIs lecheros de una finca en una ventana (por defecto últimos 30 días). */
  async computeMilkKpis(organizationId: string, farmId: string, windowDays = 30) {
    const today = new Date();
    const dayStart = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const since = new Date(dayStart.getTime() - windowDays * DAY_MS);

    const daily = await this.prisma.milkDailyByFarm.findMany({
      where: { organizationId, farmId, day: { gte: since } },
      orderBy: { day: 'asc' },
    });

    const windowLiters = daily.reduce((s, d) => s + Number(d.totalLiters), 0);
    const days = daily.length || 1;
    const avgDailyLiters = +(windowLiters / days).toFixed(2);
    const lastRow = daily.length ? daily[daily.length - 1] : null;

    // Calidad: última lectura de tanque con datos
    const lastQuality = await this.prisma.bulkTankReading.findFirst({
      where: { organizationId, farmId, readingAt: { gte: since } },
      orderBy: { readingAt: 'desc' },
    });

    const lactating = await this.prisma.lactation.count({
      where: { organizationId, animal: { farmId }, status: LactationStatus.LACTATING },
    });
    const dry = await this.prisma.animal.count({
      where: { organizationId, farmId, isActive: true, femaleStatus: FemaleAnimalStatus.HORRA_SECA },
    });

    return {
      windowDays,
      windowLiters: +windowLiters.toFixed(2),
      avgDailyLiters,
      avgPerCow: lastRow ? Number(lastRow.avgPerCow) : 0,
      lactating,
      dry,
      fatPct: lastQuality?.fatPct != null ? Number(lastQuality.fatPct) : null,
      proteinPct: lastQuality?.proteinPct != null ? Number(lastQuality.proteinPct) : null,
      sccThousands: lastQuality?.sccThousands ?? null,
      updatedAt: new Date().toISOString(),
    };
  }

  /** Mezcla los KPIs lecheros en FarmKpiSnapshot.data.milk del snapshot de hoy. */
  async snapshotAll(): Promise<{ farms: number; date: string }> {
    const today = new Date();
    const dateOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const farms = await this.prisma.farm.findMany({
      where: { isActive: true },
      select: { id: true, organizationId: true },
    });

    for (const f of farms) {
      const milk = await this.computeMilkKpis(f.organizationId, f.id);
      const existing = await this.prisma.farmKpiSnapshot.findUnique({
        where: { farmId_snapshotDate: { farmId: f.id, snapshotDate: dateOnly } },
        select: { data: true },
      });
      const data = { ...((existing?.data as object) ?? {}), milk };

      await this.prisma.farmKpiSnapshot.upsert({
        where: { farmId_snapshotDate: { farmId: f.id, snapshotDate: dateOnly } },
        create: {
          organizationId: f.organizationId,
          farmId: f.id,
          snapshotDate: dateOnly,
          data,
        },
        update: { data },
      });
    }
    return { farms: farms.length, date: dateOnly.toISOString().slice(0, 10) };
  }
}
