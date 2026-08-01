import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';
import { PrismaService } from '../../prisma/prisma.service';

const PREGNANT_STATUSES = ['PRENADA_CONFIRMADA', 'GESTANTE_AVANZADA'] as const;
const LACTATING_STATUSES = ['LACTANTE', 'RECIEN_PARIDA'] as const;

/** Concurrencia máxima de fincas procesadas en paralelo (no saturar la pool de Postgres). */
const FARM_CHUNK = 10;

/** Parte un arreglo en lotes de tamaño `size`. */
function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

export interface FarmKpis {
  farmId: string;
  totalAnimals: number;
  females: number;
  males: number;
  pregnant: number;
  lactating: number;
  calvesYtd: number;
  birthsLast12m: number;
  avgDailyGainKg: number | null;
  totalWeightKg: number | null;
  avgCalvingInterval: number | null;
  incomeYtd: number;
  expenseYtd: number;
  netYtd: number;
  milkSalesYtd: number;
}

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(private readonly prisma: PrismaService) {}

  // ─── KPIs en tiempo real ──────────────────────────────────────────────────

  async computeFarmKpis(organizationId: string, farmId: string): Promise<FarmKpis> {
    const now = new Date();
    const yearStart = new Date(now.getFullYear(), 0, 1);
    const twelveMonthsAgo = new Date(now.getFullYear(), now.getMonth() - 12, now.getDate());

    const [
      totalAnimals,
      females,
      males,
      pregnant,
      lactating,
      calvesYtd,
      birthsLast12m,
      weightAgg,
      gainAgg,
      movements,
      milkSales,
    ] = await Promise.all([
      this.prisma.animal.count({ where: { organizationId, farmId, isActive: true } }),
      this.prisma.animal.count({ where: { organizationId, farmId, isActive: true, sex: 'FEMALE' } }),
      this.prisma.animal.count({ where: { organizationId, farmId, isActive: true, sex: 'MALE' } }),
      this.prisma.animal.count({
        where: { organizationId, farmId, isActive: true, femaleStatus: { in: PREGNANT_STATUSES as any } },
      }),
      this.prisma.animal.count({
        where: { organizationId, farmId, isActive: true, femaleStatus: { in: LACTATING_STATUSES as any } },
      }),
      this.prisma.animalEvent.count({
        where: { organizationId, eventType: 'BIRTH', eventDate: { gte: yearStart }, animal: { farmId } },
      }),
      this.prisma.animalEvent.count({
        where: { organizationId, eventType: 'BIRTH', eventDate: { gte: twelveMonthsAgo }, animal: { farmId } },
      }),
      this.prisma.animal.aggregate({
        where: { organizationId, farmId, isActive: true },
        _sum: { currentWeightKg: true },
      }),
      this.prisma.animal.aggregate({
        where: { organizationId, farmId, isActive: true, dailyWeightGainKg: { not: null } },
        _avg: { dailyWeightGainKg: true },
      }),
      this.prisma.financialMovement.findMany({
        where: { organizationId, farmId, txDate: { gte: yearStart } },
        select: { type: true, amount: true },
      }),
      this.prisma.sale.aggregate({
        where: { organizationId, farmId, saleType: 'MILK', saleDate: { gte: yearStart } },
        _sum: { totalAmount: true },
      }),
    ]);

    let incomeYtd = 0;
    let expenseYtd = 0;
    for (const m of movements) {
      if (m.type === 'INCOME') incomeYtd += Number(m.amount);
      else expenseYtd += Number(m.amount);
    }

    const avgCalvingInterval = await this.avgCalvingInterval(organizationId, farmId);

    return {
      farmId,
      totalAnimals,
      females,
      males,
      pregnant,
      lactating,
      calvesYtd,
      birthsLast12m,
      avgDailyGainKg: gainAgg._avg.dailyWeightGainKg ? Number(gainAgg._avg.dailyWeightGainKg) : null,
      totalWeightKg: weightAgg._sum.currentWeightKg ? Number(weightAgg._sum.currentWeightKg) : null,
      avgCalvingInterval,
      incomeYtd,
      expenseYtd,
      netYtd: incomeYtd - expenseYtd,
      milkSalesYtd: milkSales._sum.totalAmount ? Number(milkSales._sum.totalAmount) : 0,
    };
  }

  /** Intervalo entre partos (IEP) promedio en días, de hembras con ≥2 partos. */
  private async avgCalvingInterval(organizationId: string, farmId?: string): Promise<number | null> {
    const births = await this.prisma.animalEvent.findMany({
      where: {
        organizationId,
        eventType: 'BIRTH',
        ...(farmId ? { animal: { farmId } } : {}),
      },
      select: { animalId: true, eventDate: true },
      orderBy: { eventDate: 'asc' },
    });
    const byDam = new Map<string, Date[]>();
    for (const b of births) {
      const arr = byDam.get(b.animalId) ?? [];
      arr.push(b.eventDate);
      byDam.set(b.animalId, arr);
    }
    const intervals: number[] = [];
    for (const dates of byDam.values()) {
      for (let i = 1; i < dates.length; i++) {
        const days = (dates[i]!.getTime() - dates[i - 1]!.getTime()) / 86_400_000;
        if (days > 0 && days < 1000) intervals.push(days);
      }
    }
    if (intervals.length === 0) return null;
    return intervals.reduce((s, d) => s + d, 0) / intervals.length;
  }

  // ─── Dashboard ejecutivo (agregado de fincas, tiempo real) ─────────────────

  async executiveDashboard(organizationId: string, farmId?: string) {
    const farms = await this.prisma.farm.findMany({
      where: { organizationId, isActive: true, ...(farmId ? { id: farmId } : {}) },
      select: { id: true, name: true },
    });
    const perFarm = await Promise.all(farms.map((f) => this.computeFarmKpis(organizationId, f.id)));

    const totals: Omit<FarmKpis, 'farmId' | 'avgDailyGainKg' | 'avgCalvingInterval'> & {
      avgDailyGainKg: number | null;
      avgCalvingInterval: number | null;
    } = {
      totalAnimals: 0,
      females: 0,
      males: 0,
      pregnant: 0,
      lactating: 0,
      calvesYtd: 0,
      birthsLast12m: 0,
      totalWeightKg: 0,
      incomeYtd: 0,
      expenseYtd: 0,
      netYtd: 0,
      milkSalesYtd: 0,
      avgDailyGainKg: null,
      avgCalvingInterval: null,
    };
    const gains: number[] = [];
    const ieps: number[] = [];
    for (const k of perFarm) {
      totals.totalAnimals += k.totalAnimals;
      totals.females += k.females;
      totals.males += k.males;
      totals.pregnant += k.pregnant;
      totals.lactating += k.lactating;
      totals.calvesYtd += k.calvesYtd;
      totals.birthsLast12m += k.birthsLast12m;
      totals.totalWeightKg = (totals.totalWeightKg ?? 0) + (k.totalWeightKg ?? 0);
      totals.incomeYtd += k.incomeYtd;
      totals.expenseYtd += k.expenseYtd;
      totals.netYtd += k.netYtd;
      totals.milkSalesYtd += k.milkSalesYtd;
      if (k.avgDailyGainKg != null) gains.push(k.avgDailyGainKg);
      if (k.avgCalvingInterval != null) ieps.push(k.avgCalvingInterval);
    }
    totals.avgDailyGainKg = gains.length ? gains.reduce((s, g) => s + g, 0) / gains.length : null;
    totals.avgCalvingInterval = ieps.length ? ieps.reduce((s, g) => s + g, 0) / ieps.length : null;

    // Tasa de preñez = gestantes / hembras en edad reproductiva (aprox: total hembras)
    const pregnancyRate = totals.females > 0 ? (totals.pregnant / totals.females) * 100 : 0;

    return {
      totals: { ...totals, pregnancyRate },
      farms: farms.map((f, i) => ({ ...f, kpis: perFarm[i] })),
    };
  }

  // ─── Tendencia histórica (desde snapshots del job nocturno) ────────────────

  async kpiTrend(organizationId: string, params: { farmId?: string; days?: number } = {}) {
    const days = params.days ?? 90;
    const since = new Date();
    since.setDate(since.getDate() - days);

    const snapshots = await this.prisma.farmKpiSnapshot.findMany({
      where: {
        organizationId,
        snapshotDate: { gte: since },
        ...(params.farmId ? { farmId: params.farmId } : {}),
      },
      orderBy: { snapshotDate: 'asc' },
    });

    // Agregar por fecha (suma de fincas si no se filtra)
    const byDate = new Map<string, { date: string; totalAnimals: number; netYtd: number; milkSalesYtd: number; calvesYtd: number }>();
    for (const s of snapshots) {
      const key = s.snapshotDate.toISOString().slice(0, 10);
      const cur = byDate.get(key) ?? { date: key, totalAnimals: 0, netYtd: 0, milkSalesYtd: 0, calvesYtd: 0 };
      cur.totalAnimals += s.totalAnimals;
      cur.netYtd += s.netYtd ? Number(s.netYtd) : 0;
      cur.milkSalesYtd += s.milkSalesYtd ? Number(s.milkSalesYtd) : 0;
      cur.calvesYtd += s.calvesYtd;
      byDate.set(key, cur);
    }
    return Array.from(byDate.values());
  }

  // ─── Series reproductivas (card 75) ────────────────────────────────────────

  async reproductiveSeries(organizationId: string, farmId?: string) {
    const births = await this.prisma.animalEvent.findMany({
      where: { organizationId, eventType: 'BIRTH', ...(farmId ? { animal: { farmId } } : {}) },
      select: { animalId: true, eventDate: true },
      orderBy: { eventDate: 'asc' },
    });

    // IEP por mes del 2º+ parto
    const byDam = new Map<string, Date[]>();
    for (const b of births) {
      const arr = byDam.get(b.animalId) ?? [];
      arr.push(b.eventDate);
      byDam.set(b.animalId, arr);
    }
    const iepByMonth = new Map<string, number[]>();
    for (const dates of byDam.values()) {
      for (let i = 1; i < dates.length; i++) {
        const days = (dates[i]!.getTime() - dates[i - 1]!.getTime()) / 86_400_000;
        if (days <= 0 || days >= 1000) continue;
        const key = dates[i]!.toISOString().slice(0, 7);
        const arr = iepByMonth.get(key) ?? [];
        arr.push(days);
        iepByMonth.set(key, arr);
      }
    }
    const calvingInterval = Array.from(iepByMonth.entries())
      .map(([month, vals]) => ({ month, avgDays: Math.round(vals.reduce((s, v) => s + v, 0) / vals.length), count: vals.length }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // Días abiertos: días entre parto y siguiente servicio (inseminación/monta)
    const services = await this.prisma.animalEvent.findMany({
      where: {
        organizationId,
        eventType: { in: ['INSEMINATION', 'NATURAL_MATING'] },
        ...(farmId ? { animal: { farmId } } : {}),
      },
      select: { animalId: true, eventDate: true },
      orderBy: { eventDate: 'asc' },
    });
    const servicesByDam = new Map<string, Date[]>();
    for (const s of services) {
      const arr = servicesByDam.get(s.animalId) ?? [];
      arr.push(s.eventDate);
      servicesByDam.set(s.animalId, arr);
    }
    const openDaysByMonth = new Map<string, number[]>();
    for (const [dam, calvings] of byDam.entries()) {
      const svcs = servicesByDam.get(dam) ?? [];
      for (const calving of calvings) {
        const next = svcs.find((d) => d.getTime() > calving.getTime());
        if (!next) continue;
        const days = (next.getTime() - calving.getTime()) / 86_400_000;
        if (days <= 0 || days >= 500) continue;
        const key = calving.toISOString().slice(0, 7);
        const arr = openDaysByMonth.get(key) ?? [];
        arr.push(days);
        openDaysByMonth.set(key, arr);
      }
    }
    const openDays = Array.from(openDaysByMonth.entries())
      .map(([month, vals]) => ({ month, avgDays: Math.round(vals.reduce((s, v) => s + v, 0) / vals.length), count: vals.length }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // Nacimientos por mes
    const birthsByMonth = new Map<string, number>();
    for (const b of births) {
      const key = b.eventDate.toISOString().slice(0, 7);
      birthsByMonth.set(key, (birthsByMonth.get(key) ?? 0) + 1);
    }
    const birthsSeries = Array.from(birthsByMonth.entries())
      .map(([month, count]) => ({ month, count }))
      .sort((a, b) => a.month.localeCompare(b.month));

    return { calvingInterval, openDays, birthsSeries };
  }

  // ─── Series productivas: GMD real + leche real + curva Wood (card 76) ──────

  async productiveSeries(
    organizationId: string,
    params: { farmId?: string; a?: number; b?: number; c?: number } = {},
  ) {
    // GMD mensual desde pesajes (eventos WEIGHT con data.weightKg)
    const weights = await this.prisma.animalEvent.findMany({
      where: { organizationId, eventType: 'WEIGHT', ...(params.farmId ? { animal: { farmId: params.farmId } } : {}) },
      select: { animalId: true, eventDate: true, data: true },
      orderBy: { eventDate: 'asc' },
    });
    const byAnimal = new Map<string, Array<{ date: Date; kg: number }>>();
    for (const w of weights) {
      const kg = Number((w.data as any)?.weightKg ?? (w.data as any)?.weight);
      if (!kg || Number.isNaN(kg)) continue;
      const arr = byAnimal.get(w.animalId) ?? [];
      arr.push({ date: w.eventDate, kg });
      byAnimal.set(w.animalId, arr);
    }
    const gmdByMonth = new Map<string, number[]>();
    for (const series of byAnimal.values()) {
      for (let i = 1; i < series.length; i++) {
        const days = (series[i]!.date.getTime() - series[i - 1]!.date.getTime()) / 86_400_000;
        if (days <= 0) continue;
        const gmd = (series[i]!.kg - series[i - 1]!.kg) / days;
        if (gmd < -2 || gmd > 5) continue; // descartar outliers
        const key = series[i]!.date.toISOString().slice(0, 7);
        const arr = gmdByMonth.get(key) ?? [];
        arr.push(gmd);
        gmdByMonth.set(key, arr);
      }
    }
    const gmdSeries = Array.from(gmdByMonth.entries())
      .map(([month, vals]) => ({ month, avgGmd: +(vals.reduce((s, v) => s + v, 0) / vals.length).toFixed(3), samples: vals.length }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // Proyección GMD: regresión lineal simple sobre la serie mensual
    const gmdProjection = this.linearProjection(gmdSeries.map((g) => g.avgGmd), 3);

    // Leche vendida por mes (litros) desde Sales MILK
    const milkSales = await this.prisma.sale.findMany({
      where: { organizationId, saleType: 'MILK', ...(params.farmId ? { farmId: params.farmId } : {}) },
      select: { saleDate: true, quantity: true, totalAmount: true },
      orderBy: { saleDate: 'asc' },
    });
    const milkByMonth = new Map<string, { liters: number; amount: number }>();
    for (const s of milkSales) {
      const key = s.saleDate.toISOString().slice(0, 7);
      const cur = milkByMonth.get(key) ?? { liters: 0, amount: 0 };
      cur.liters += Number(s.quantity);
      cur.amount += Number(s.totalAmount);
      milkByMonth.set(key, cur);
    }
    const milkSeries = Array.from(milkByMonth.entries())
      .map(([month, v]) => ({ month, liters: +v.liters.toFixed(1), amount: +v.amount.toFixed(0) }))
      .sort((a, b) => a.month.localeCompare(b.month));

    // Curva de lactancia (modelo de Wood): y(t) = a · t^b · e^(-c·t)
    // Parámetros por defecto calibrados para doble propósito tropical.
    const a = params.a ?? 8.5;
    const b = params.b ?? 0.18;
    const c = params.c ?? 0.0035;
    const lactationCurve: Array<{ day: number; liters: number }> = [];
    let peakDay = 0;
    let peakLiters = 0;
    let total305 = 0;
    for (let t = 1; t <= 305; t += 5) {
      const liters = +(a * Math.pow(t, b) * Math.exp(-c * t)).toFixed(2);
      lactationCurve.push({ day: t, liters });
      if (liters > peakLiters) {
        peakLiters = liters;
        peakDay = t;
      }
    }
    for (let t = 1; t <= 305; t++) {
      total305 += a * Math.pow(t, b) * Math.exp(-c * t);
    }

    return {
      gmdSeries,
      gmdProjection,
      milkSeries,
      lactationCurve,
      lactationParams: { a, b, c, peakDay, peakLiters: +peakLiters.toFixed(2), total305: Math.round(total305) },
    };
  }

  private linearProjection(values: number[], steps: number): Array<{ index: number; value: number }> {
    if (values.length < 2) return [];
    const n = values.length;
    const xs = values.map((_, i) => i);
    const sumX = xs.reduce((s, x) => s + x, 0);
    const sumY = values.reduce((s, y) => s + y, 0);
    const sumXY = xs.reduce((s, x, i) => s + x * values[i]!, 0);
    const sumXX = xs.reduce((s, x) => s + x * x, 0);
    const slope = (n * sumXY - sumX * sumY) / (n * sumXX - sumX * sumX || 1);
    const intercept = (sumY - slope * sumX) / n;
    const out: Array<{ index: number; value: number }> = [];
    for (let i = 0; i < steps; i++) {
      const idx = n + i;
      out.push({ index: idx, value: +(slope * idx + intercept).toFixed(3) });
    }
    return out;
  }

  // ─── Comparativa entre fincas (card 77) ────────────────────────────────────

  async farmComparison(organizationId: string) {
    const farms = await this.prisma.farm.findMany({
      where: { organizationId, isActive: true },
      select: { id: true, name: true, hectares: true, farmType: true },
    });
    // TODO(perf): esta comparativa recalcula ~12 queries por finca en caliente. Si el
    // costo crece, considerar leer del FarmKpiSnapshot más reciente (job de las 2 AM)
    // en vez de recomputar; hoy se mantiene en tiempo real porque añade hectares/
    // stockingRate que no están en el snapshot. Mientras tanto, acotamos la
    // concurrencia en lotes para no abrir N conexiones simultáneas en organizaciones
    // con muchas fincas.
    const rows: Array<{
      farmId: string;
      name: string;
      farmType: (typeof farms)[number]['farmType'];
      hectares: number | null;
      totalAnimals: number;
      stockingRate: number | null;
      pregnancyRate: number;
      avgDailyGainKg: number | null;
      avgCalvingInterval: number | null;
      netYtd: number;
      milkSalesYtd: number;
    }> = [];
    for (const batch of chunk(farms, FARM_CHUNK)) {
      const part = await Promise.all(
        batch.map(async (f) => {
          const k = await this.computeFarmKpis(organizationId, f.id);
          const ha = f.hectares ? Number(f.hectares) : null;
          return {
            farmId: f.id,
            name: f.name,
            farmType: f.farmType,
            hectares: ha,
            totalAnimals: k.totalAnimals,
            stockingRate: ha && ha > 0 ? +(k.totalAnimals / ha).toFixed(2) : null, // cabezas/ha
            pregnancyRate: k.females > 0 ? +((k.pregnant / k.females) * 100).toFixed(1) : 0,
            avgDailyGainKg: k.avgDailyGainKg,
            avgCalvingInterval: k.avgCalvingInterval,
            netYtd: k.netYtd,
            milkSalesYtd: k.milkSalesYtd,
          };
        }),
      );
      rows.push(...part);
    }
    return rows;
  }

  // ─── Job nocturno: snapshot de KPIs por finca (card 73) ────────────────────

  @Cron(CronExpression.EVERY_DAY_AT_2AM)
  async nightlySnapshot() {
    this.logger.log('Iniciando snapshot nocturno de KPIs por finca...');
    const result = await this.snapshotAllFarms();
    this.logger.log(`Snapshot completado: ${result.farms} fincas procesadas.`);
  }

  async snapshotAllFarms(): Promise<{ farms: number; date: string }> {
    const today = new Date();
    const dateOnly = new Date(today.getFullYear(), today.getMonth(), today.getDate());
    const farms = await this.prisma.farm.findMany({
      where: { isActive: true },
      select: { id: true, organizationId: true },
    });
    // Antes era secuencial (cada finca ~12 queries × N fincas en serie → cuello de
    // botella del cron). Ahora se procesa en lotes acotados: dentro de cada lote, el
    // cómputo de KPIs y su upsert van en paralelo; los lotes se encadenan para no
    // saturar la pool de conexiones de Postgres.
    for (const batch of chunk(farms, FARM_CHUNK)) {
      await Promise.all(
        batch.map(async (f) => {
          const k = await this.computeFarmKpis(f.organizationId, f.id);
          const values = {
            totalAnimals: k.totalAnimals,
            females: k.females,
            males: k.males,
            pregnant: k.pregnant,
            lactating: k.lactating,
            calvesYtd: k.calvesYtd,
            birthsLast12m: k.birthsLast12m,
            avgDailyGainKg: k.avgDailyGainKg,
            totalWeightKg: k.totalWeightKg,
            avgCalvingInterval: k.avgCalvingInterval,
            incomeYtd: k.incomeYtd,
            expenseYtd: k.expenseYtd,
            netYtd: k.netYtd,
            milkSalesYtd: k.milkSalesYtd,
          };
          await this.prisma.farmKpiSnapshot.upsert({
            where: { farmId_snapshotDate: { farmId: f.id, snapshotDate: dateOnly } },
            create: {
              organizationId: f.organizationId,
              farmId: f.id,
              snapshotDate: dateOnly,
              ...values,
            },
            update: values,
          });
        }),
      );
    }
    return { farms: farms.length, date: dateOnly.toISOString().slice(0, 10) };
  }
}
