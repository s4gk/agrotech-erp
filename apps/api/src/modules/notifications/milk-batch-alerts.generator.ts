import { Injectable, Logger } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { NotificationSeverity, NotificationType } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { NotificationsService } from './notifications.service';
import {
  settleQuality,
  DEFAULT_RULES,
  QualityRuleSet,
  SCC_HEALTH_ALERT_THOUSANDS,
} from '../milk/lib/quality-pricing';

const DAY_MS = 24 * 60 * 60 * 1000;
const today0 = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
};
const dimOf = (calving: Date) => Math.floor((Date.now() - new Date(calving).getTime()) / DAY_MS);
const ymd = (d: Date) => d.toISOString().slice(0, 10);

/**
 * Generador de alertas de producción lechera y lotes ganaderos.
 * Corre a las 06:30 (tras el generador general de las 06:00). Idempotente por dedupeKey.
 */
@Injectable()
export class MilkBatchAlertsGenerator {
  private readonly logger = new Logger(MilkBatchAlertsGenerator.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
  ) {}

  @Cron('30 6 * * *', { name: 'milk-batch-alerts' })
  async runDaily() {
    this.logger.log('Generador de alertas milk/batch...');
    const orgs = await this.prisma.organization.findMany({ select: { id: true } });
    for (const org of orgs) {
      try {
        await this.generateForOrganization(org.id);
      } catch (err) {
        this.logger.error(`Falló alertas milk/batch org ${org.id}: ${(err as Error).message}`);
      }
    }
  }

  private async getRules(organizationId: string): Promise<QualityRuleSet> {
    const row = await this.prisma.milkPricingRule.findUnique({ where: { organizationId } });
    return row ? ({ ...DEFAULT_RULES, ...(row.rules as object) } as QualityRuleSet) : DEFAULT_RULES;
  }

  async generateForOrganization(organizationId: string) {
    let count = 0;
    count += await this.tankAlerts(organizationId);
    count += await this.cowQualityAlerts(organizationId);
    count += await this.lactationAlerts(organizationId);
    count += await this.milkDropAlerts(organizationId);
    count += await this.batchAlerts(organizationId);
    return { organizationId, generated: count };
  }

  /** Calidad de tanque: RCS alto, temperatura fuera de cadena de frío, penalización de pago. */
  private async tankAlerts(organizationId: string): Promise<number> {
    const rules = await this.getRules(organizationId);
    const since = new Date(Date.now() - 2 * DAY_MS);
    // Última lectura por finca en las últimas 48h
    const readings = await this.prisma.bulkTankReading.findMany({
      where: { organizationId, readingAt: { gte: since } },
      orderBy: { readingAt: 'desc' },
    });
    const seenFarms = new Set<string>();
    let n = 0;
    for (const r of readings) {
      if (seenFarms.has(r.farmId)) continue; // solo la más reciente por finca
      seenFarms.add(r.farmId);
      const day = ymd(r.readingAt);

      if (r.sccThousands != null && r.sccThousands > SCC_HEALTH_ALERT_THOUSANDS) {
        await this.notifications.upsert({
          organizationId,
          type: NotificationType.HIGH_SCC,
          severity: r.sccThousands > 750 ? NotificationSeverity.CRITICAL : NotificationSeverity.WARNING,
          title: 'RCS alto en tanque',
          message: `Tanque: RCS ${r.sccThousands}k cél/mL (umbral ${SCC_HEALTH_ALERT_THOUSANDS}k). Posible mastitis en el hato.`,
          link: `/farms/${r.farmId}/milk`,
          farmId: r.farmId,
          dedupeKey: `tank-scc:${r.farmId}:${day}`,
        });
        n++;
      }

      if (r.temperatureC != null && Number(r.temperatureC) > rules.temperature.maxC) {
        await this.notifications.upsert({
          organizationId,
          type: NotificationType.TANK_TEMP_ALERT,
          severity: NotificationSeverity.CRITICAL,
          title: 'Temperatura de tanque fuera de rango',
          message: `Tanque a ${Number(r.temperatureC)}°C (máx ${rules.temperature.maxC}°C). Riesgo de rechazo del acopio.`,
          link: `/farms/${r.farmId}/milk`,
          farmId: r.farmId,
          dedupeKey: `tank-temp:${r.farmId}:${day}`,
        });
        n++;
      }

      // Penalización de pago
      const settlement = settleQuality(
        Number(r.volumeLiters),
        {
          fatPct: r.fatPct != null ? Number(r.fatPct) : null,
          proteinPct: r.proteinPct != null ? Number(r.proteinPct) : null,
          sccThousands: r.sccThousands,
          cbtThousands: r.cbtThousands,
          temperatureC: r.temperatureC != null ? Number(r.temperatureC) : null,
          freezingPoint: r.freezingPoint != null ? Number(r.freezingPoint) : null,
        },
        rules,
      );
      if (settlement.penalized) {
        const factors = settlement.adjustments.filter((a) => a.perLiter < 0).map((a) => a.factor).join(', ');
        await this.notifications.upsert({
          organizationId,
          type: NotificationType.QUALITY_PENALTY,
          severity: NotificationSeverity.WARNING,
          title: 'Penalización de calidad en el acopio',
          message: `Precio final $${settlement.finalPricePerLiter}/L (base $${settlement.basePrice}). Penaliza: ${factors}.`,
          link: `/farms/${r.farmId}/milk`,
          farmId: r.farmId,
          dedupeKey: `quality-penalty:${r.farmId}:${day}`,
        });
        n++;
      }
    }
    return n;
  }

  /** RCS individual alto en pruebas de control lechero recientes. */
  private async cowQualityAlerts(organizationId: string): Promise<number> {
    const since = new Date(Date.now() - 7 * DAY_MS);
    const tests = await this.prisma.milkQualityTest.findMany({
      where: { organizationId, sampleDate: { gte: since }, sccThousands: { gt: SCC_HEALTH_ALERT_THOUSANDS } },
      include: { animal: { select: { id: true, farmId: true, name: true, officialTag: true, privateTag: true } } },
      orderBy: { sampleDate: 'desc' },
    });
    const seen = new Set<string>();
    let n = 0;
    for (const t of tests) {
      if (seen.has(t.animalId)) continue;
      seen.add(t.animalId);
      const tag = t.animal.officialTag ?? t.animal.privateTag ?? t.animal.name ?? t.animal.id.slice(0, 8);
      await this.notifications.upsert({
        organizationId,
        type: NotificationType.HIGH_SCC,
        severity: NotificationSeverity.WARNING,
        title: 'RCS alto individual',
        message: `${tag}: RCS ${t.sccThousands}k cél/mL. Revisar mastitis subclínica.`,
        link: `/farms/${t.animal.farmId}/animals/${t.animal.id}`,
        animalId: t.animal.id,
        farmId: t.animal.farmId,
        dedupeKey: `cow-scc:${t.animalId}:${ymd(t.sampleDate)}`,
      });
      n++;
    }
    return n;
  }

  /** Secado pendiente (DIM ≥ 305) y pico de lactancia recién alcanzado. */
  private async lactationAlerts(organizationId: string): Promise<number> {
    const lactations = await this.prisma.lactation.findMany({
      where: { organizationId, status: 'LACTATING' },
      include: { animal: { select: { id: true, farmId: true, name: true, officialTag: true, privateTag: true, isActive: true } } },
    });
    let n = 0;
    for (const l of lactations) {
      if (!l.animal.isActive) continue;
      const tag = l.animal.officialTag ?? l.animal.privateTag ?? l.animal.name ?? l.animal.id.slice(0, 8);
      const dim = dimOf(l.calvingDate);

      if (dim >= 305) {
        await this.notifications.upsert({
          organizationId,
          type: NotificationType.DRY_OFF_DUE,
          severity: dim >= 320 ? NotificationSeverity.WARNING : NotificationSeverity.INFO,
          title: 'Secado pendiente',
          message: `${tag}: ${dim} días en leche (≥305). Considerar secado.`,
          link: `/farms/${l.animal.farmId}/animals/${l.animal.id}`,
          animalId: l.animal.id,
          farmId: l.animal.farmId,
          dedupeKey: `dry-off:${l.id}:${ymd(today0())}`,
        });
        n++;
      }

      // Pico recién alcanzado (dentro de los 7 días posteriores al pico estimado)
      if (l.peakDim != null && l.peakLiters != null && dim >= l.peakDim && dim <= l.peakDim + 7) {
        await this.notifications.upsert({
          organizationId,
          type: NotificationType.LACTATION_PEAK,
          severity: NotificationSeverity.INFO,
          title: 'Pico de lactancia',
          message: `${tag}: pico ~${Number(l.peakLiters)} L hacia DIM ${l.peakDim}. Ajustar concentrado.`,
          link: `/farms/${l.animal.farmId}/animals/${l.animal.id}`,
          animalId: l.animal.id,
          farmId: l.animal.farmId,
          dedupeKey: `lactation-peak:${l.id}:${l.peakDim}`,
        });
        n++;
      }
    }
    return n;
  }

  /** Caída brusca de producción individual (posible mastitis/enfermedad). */
  private async milkDropAlerts(organizationId: string): Promise<number> {
    const since = new Date(Date.now() - 8 * DAY_MS);
    const rows = await this.prisma.milkDailyByAnimal.findMany({
      where: { organizationId, day: { gte: since } },
      orderBy: { day: 'asc' },
    });
    // Agrupar por animal
    const byAnimal = new Map<string, { farmId: string; series: { day: Date; liters: number }[] }>();
    for (const r of rows) {
      const e = byAnimal.get(r.animalId) ?? { farmId: r.farmId, series: [] };
      e.series.push({ day: r.day, liters: Number(r.totalLiters) });
      byAnimal.set(r.animalId, e);
    }
    // Precargar de una sola vez los animales de todas las series (antes: 1 findUnique
    // por animal con caída → N+1). Indexamos por id para resolver en memoria.
    const dropAnimalIds = [...byAnimal.keys()];
    const dropAnimals = dropAnimalIds.length
      ? await this.prisma.animal.findMany({
          where: { id: { in: dropAnimalIds } },
          select: { id: true, name: true, officialTag: true, privateTag: true, isActive: true },
        })
      : [];
    const animalById = new Map(dropAnimals.map((a) => [a.id, a]));

    let n = 0;
    for (const [animalId, { farmId, series }] of byAnimal) {
      if (series.length < 4) continue; // se necesita histórico
      const last = series[series.length - 1];
      const prev = series.slice(0, -1);
      const baseline = prev.reduce((s, p) => s + p.liters, 0) / prev.length;
      if (baseline <= 0) continue;
      const dropPct = (1 - last.liters / baseline) * 100;
      if (dropPct >= 25) {
        const animal = animalById.get(animalId);
        if (!animal?.isActive) continue;
        const tag = animal.officialTag ?? animal.privateTag ?? animal.name ?? animalId.slice(0, 8);
        await this.notifications.upsert({
          organizationId,
          type: NotificationType.MILK_DROP,
          severity: dropPct >= 40 ? NotificationSeverity.WARNING : NotificationSeverity.INFO,
          title: 'Caída de producción',
          message: `${tag}: ${last.liters.toFixed(1)} L (−${dropPct.toFixed(0)}% vs. ${baseline.toFixed(1)} L promedio). Revisar.`,
          link: `/farms/${farmId}/animals/${animalId}`,
          animalId,
          farmId,
          dedupeKey: `milk-drop:${animalId}:${ymd(last.day)}`,
        });
        n++;
      }
    }
    return n;
  }

  /** Alertas de lotes: cuarentena lista para liberar, engorde listo, retiros activos. */
  private async batchAlerts(organizationId: string): Promise<number> {
    const batches = await this.prisma.animalBatch.findMany({
      where: { organizationId, status: 'ACTIVE' },
    });

    // Precargar membresías activas de TODOS los lotes y el conjunto de animales con
    // retiro vigente en una sola pasada (antes: 1 findMany + 1 count por lote → N+1).
    const batchIds = batches.map((b) => b.id);
    const memberships = batchIds.length
      ? await this.prisma.batchMembership.findMany({
          where: { batchId: { in: batchIds }, leftAt: null },
          select: { batchId: true, animalId: true },
        })
      : [];
    const membersByBatch = new Map<string, string[]>();
    const allMemberIds = new Set<string>();
    for (const m of memberships) {
      const arr = membersByBatch.get(m.batchId) ?? [];
      arr.push(m.animalId);
      membersByBatch.set(m.batchId, arr);
      allMemberIds.add(m.animalId);
    }
    const now = new Date();
    const withholdAnimals = allMemberIds.size
      ? await this.prisma.animal.findMany({
          where: {
            id: { in: [...allMemberIds] },
            OR: [{ milkWithholdUntil: { gt: now } }, { meatWithholdUntil: { gt: now } }],
          },
          select: { id: true },
        })
      : [];
    const withholdSet = new Set(withholdAnimals.map((a) => a.id));

    let n = 0;
    for (const b of batches) {
      // Cuarentena: liberación lista
      if (b.batchType === 'QUARANTINE') {
        const elapsed = Math.floor((Date.now() - new Date(b.createdAt).getTime()) / DAY_MS);
        const minDays = b.minQuarantineDays ?? 0;
        const byDate = b.releaseDate ? new Date(b.releaseDate) <= now : false;
        if ((minDays > 0 && elapsed >= minDays) || byDate) {
          await this.notifications.upsert({
            organizationId,
            type: NotificationType.QUARANTINE_RELEASE_DUE,
            severity: NotificationSeverity.WARNING,
            title: 'Cuarentena lista para liberar',
            message: `Lote ${b.code}: ${elapsed} días en cuarentena (mín ${minDays}). Liberar tras pruebas.`,
            link: `/farms/${b.farmId}/batches`,
            farmId: b.farmId,
            dedupeKey: `quarantine-release:${b.id}:${ymd(today0())}`,
          });
          n++;
        }
      }

      // Engorde: peso objetivo alcanzado
      if (b.batchType === 'FATTENING' && b.targetWeightKg != null && b.avgWeightKg != null) {
        if (Number(b.avgWeightKg) >= Number(b.targetWeightKg)) {
          await this.notifications.upsert({
            organizationId,
            type: NotificationType.BATCH_TARGET_REACHED,
            severity: NotificationSeverity.INFO,
            title: 'Lote listo para venta',
            message: `Lote ${b.code}: peso promedio ${Number(b.avgWeightKg)} kg ≥ objetivo ${Number(b.targetWeightKg)} kg.`,
            link: `/farms/${b.farmId}/batches`,
            farmId: b.farmId,
            dedupeKey: `batch-target:${b.id}:${ymd(today0())}`,
          });
          n++;
        }
      }

      // Retiro de fármaco activo en miembros del lote (resuelto en memoria)
      const memberIds = membersByBatch.get(b.id) ?? [];
      if (memberIds.length) {
        const withhold = memberIds.reduce((c, id) => c + (withholdSet.has(id) ? 1 : 0), 0);
        if (withhold > 0) {
          await this.notifications.upsert({
            organizationId,
            type: NotificationType.BATCH_WITHHOLD_ACTIVE,
            severity: NotificationSeverity.INFO,
            title: 'Retiro de fármaco activo en lote',
            message: `Lote ${b.code}: ${withhold} animal(es) con período de retiro vigente.`,
            link: `/farms/${b.farmId}/batches`,
            farmId: b.farmId,
            dedupeKey: `batch-withhold:${b.id}:${ymd(today0())}`,
          });
          n++;
        }
      }
    }
    return n;
  }
}
