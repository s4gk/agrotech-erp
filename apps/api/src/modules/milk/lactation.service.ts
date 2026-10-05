import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { resolveListWindow, buildPageFromWindow } from '../../common/pagination/paginate.util';
import {
  AnimalEventType,
  FemaleAnimalStatus,
  LactationStatus,
} from '@agrotech/shared';
import {
  fitWoodCurve,
  peakFromWood,
  persistency,
  woodPersistencyIndex,
  project305,
  predictRange,
  woodYield,
  DailyPoint,
} from './lib/lactation-curve';
import { OpenLactationDto } from './dto/milk.dto';

const DAY_MS = 1000 * 60 * 60 * 24;

function diffDays(from: Date, to: Date): number {
  return Math.floor((to.getTime() - from.getTime()) / DAY_MS);
}

@Injectable()
export class LactationService {
  constructor(private readonly prisma: PrismaService) {}

  /** Abre una nueva lactancia (parto). Cierra la anterior si seguía abierta. */
  async open(organizationId: string, dto: OpenLactationDto, createdById?: string) {
    const calvingDate = new Date(dto.calvingDate);

    // Cerrar lactancia previa activa
    const prev = await this.prisma.lactation.findFirst({
      where: { animalId: dto.animalId, organizationId, status: { not: LactationStatus.CLOSED } },
      orderBy: { lactationNumber: 'desc' },
    });
    if (prev) {
      await this.prisma.lactation.update({
        where: { id: prev.id },
        data: { status: LactationStatus.CLOSED, dryOffDate: prev.dryOffDate ?? calvingDate },
      });
    }

    const lactationNumber = dto.lactationNumber ?? (prev ? prev.lactationNumber + 1 : 1);

    const event = await this.prisma.animalEvent.create({
      data: {
        animalId: dto.animalId,
        organizationId,
        eventType: AnimalEventType.CALVING_LACTATION,
        eventDate: calvingDate,
        data: { lactationNumber },
        createdById,
      },
    });

    const lactation = await this.prisma.lactation.create({
      data: {
        organizationId,
        animalId: dto.animalId,
        lactationNumber,
        calvingDate,
        calvingEventId: event.id,
        status: LactationStatus.LACTATING,
      },
    });

    // El animal pasa a estado lactante
    await this.prisma.animal.update({
      where: { id: dto.animalId },
      data: { femaleStatus: FemaleAnimalStatus.LACTANTE },
    });

    return lactation;
  }

  /** Seca la vaca: cierra la lactancia activa y actualiza el estado del animal. */
  async dryOff(organizationId: string, animalId: string, dryOffDate: string, createdById?: string) {
    const lactation = await this.prisma.lactation.findFirst({
      where: { animalId, organizationId, status: LactationStatus.LACTATING },
      orderBy: { lactationNumber: 'desc' },
    });
    if (!lactation) throw new NotFoundException('No hay lactancia activa para esta vaca');

    const date = new Date(dryOffDate);
    await this.prisma.animalEvent.create({
      data: {
        animalId,
        organizationId,
        eventType: AnimalEventType.DRYING,
        eventDate: date,
        data: { lactationNumber: lactation.lactationNumber },
        createdById,
      },
    });

    const updated = await this.prisma.lactation.update({
      where: { id: lactation.id },
      data: { status: LactationStatus.DRY, dryOffDate: date },
    });

    await this.prisma.animal.update({
      where: { id: animalId },
      data: { femaleStatus: FemaleAnimalStatus.HORRA_SECA },
    });

    await this.recomputeMetrics(lactation.id);
    return updated;
  }

  /** Devuelve la lactancia activa (LACTATING) de un animal, o null. */
  async getActive(organizationId: string, animalId: string) {
    return this.prisma.lactation.findFirst({
      where: { animalId, organizationId, status: LactationStatus.LACTATING },
      orderBy: { lactationNumber: 'desc' },
    });
  }

  async listByAnimal(organizationId: string, animalId: string, page?: number, limit?: number) {
    // Sin take previo → fallbackTake = undefined: devuelve todas las lactancias
    // del animal (historial completo, número típicamente pequeño).
    const w = resolveListWindow({ page, limit });
    const where = { animalId, organizationId };
    const [data, total] = await this.prisma.$transaction([
      this.prisma.lactation.findMany({
        where,
        orderBy: { lactationNumber: 'asc' },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.lactation.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  /** Serie diaria (litros sumados por DIM) de una lactancia. */
  private async dailyPoints(lactationId: string): Promise<DailyPoint[]> {
    const records = await this.prisma.milkYieldRecord.findMany({
      where: { lactationId, discardReason: null },
      select: { dim: true, liters: true },
    });
    const byDim = new Map<number, number>();
    for (const r of records) {
      if (r.dim == null) continue;
      byDim.set(r.dim, (byDim.get(r.dim) ?? 0) + Number(r.liters));
    }
    return [...byDim.entries()]
      .map(([dim, liters]) => ({ dim, liters }))
      .sort((a, b) => a.dim - b.dim);
  }

  /**
   * Recalcula pico, persistencia, DIM, total, parámetros de Wood y proyección 305 d.
   * Idempotente: puede llamarse tras cada cierre de sesión.
   */
  async recomputeMetrics(lactationId: string, organizationId?: string) {
    // Si se pasa organizationId, la lactancia debe pertenecer a ese tenant
    // (evita IDOR cuando el id llega desde un endpoint público).
    const lactation = await this.prisma.lactation.findFirst({
      where: organizationId ? { id: lactationId, organizationId } : { id: lactationId },
    });
    if (!lactation) throw new NotFoundException('Lactancia no encontrada');

    const points = await this.dailyPoints(lactationId);
    const totalLiters = +points.reduce((s, p) => s + p.liters, 0).toFixed(2);

    const endDate = lactation.dryOffDate ?? new Date();
    const daysInMilk = Math.max(0, diffDays(lactation.calvingDate, endDate));

    const fit = fitWoodCurve(points);
    let peakLiters: number | null = null;
    let peakDim: number | null = null;
    // persistencyPct: SIEMPRE un porcentaje observado (0–100+), apto para Decimal(5,2).
    let persistencyPct: number | null = null;
    // woodPersistencyIndex: índice S de Wood (adimensional, puede ser negativo o
    // grande). Antes se mezclaba con persistencyPct → overflow del Decimal(5,2).
    let woodPersistency: number | null = null;
    let proj305: number | null = null;

    // Pico observado como respaldo
    if (points.length) {
      const obs = points.reduce((m, p) => (p.liters > m.liters ? p : m), points[0]);
      peakLiters = +obs.liters.toFixed(2);
      peakDim = obs.dim;
    }

    if (fit && fit.r2 >= 0.5) {
      const peak = peakFromWood(fit);
      if (peak && peak.peakLiters > 0) {
        peakLiters = peak.peakLiters;
        peakDim = peak.peakDim;
      }
      proj305 = project305(fit);
      woodPersistency = woodPersistencyIndex(fit);
    }
    // La persistencia "de negocio" (%) se calcula siempre a partir del pico observado.
    if (peakLiters) {
      persistencyPct = persistency(points, peakLiters);
    }

    // Un número que no cabe en su columna se guarda como "sin dato": la métrica
    // es un adorno del cierre del ordeño, no una razón para tumbarlo.
    const fits = (v: number | null, max: number) =>
      v !== null && Number.isFinite(v) && Math.abs(v) < max ? v : null;

    return this.prisma.lactation.update({
      where: { id: lactationId },
      data: {
        totalLiters,
        daysInMilk,
        peakLiters: fits(peakLiters, 1e6),
        peakDim: fits(peakDim, 1e5),
        persistencyPct: fits(persistencyPct, 1e3),
        woodPersistencyIndex: fits(woodPersistency, 1e4),
        proj305Liters: fits(proj305, 1e8),
        woodA: fit?.a ?? null,
        woodB: fit?.b ?? null,
        woodC: fit?.c ?? null,
        woodR2: fit?.r2 ?? null,
        metricsUpdatedAt: new Date(),
      },
    });
  }

  /** Curva de lactancia: puntos reales + curva de Wood ajustada + pico + proyección. */
  async getCurve(organizationId: string, lactationId: string) {
    const lactation = await this.prisma.lactation.findFirst({
      where: { id: lactationId, organizationId },
    });
    if (!lactation) throw new NotFoundException('Lactancia no encontrada');

    const points = await this.dailyPoints(lactationId);
    const fit = fitWoodCurve(points);
    const curve = fit
      ? Array.from({ length: 31 }, (_, i) => {
          const dim = i * 10 + 1;
          return { dim, liters: +woodYield(fit, dim).toFixed(2) };
        })
      : [];

    return {
      lactation,
      points,
      wood: fit
        ? { a: +fit.a.toFixed(4), b: +fit.b.toFixed(6), c: +fit.c.toFixed(6), r2: +fit.r2.toFixed(4), n: fit.n }
        : null,
      curve,
      peak: fit ? peakFromWood(fit) : null,
      projected305: fit && fit.r2 >= 0.5 ? project305(fit) : null,
      lowConfidence: !fit || fit.r2 < 0.5,
    };
  }

  /** Predicción de producción futura (próximos `days` días). */
  async forecast(organizationId: string, lactationId: string, days = 30) {
    const lactation = await this.prisma.lactation.findFirst({
      where: { id: lactationId, organizationId },
    });
    if (!lactation) throw new NotFoundException('Lactancia no encontrada');

    const points = await this.dailyPoints(lactationId);
    const fit = fitWoodCurve(points);
    const currentDim = Math.max(1, diffDays(lactation.calvingDate, new Date()));

    if (!fit) {
      return { method: 'insufficient_data', currentDim, prediction: [] };
    }
    const lowConfidence = fit.r2 < 0.5;
    return {
      method: lowConfidence ? 'wood_low_confidence' : 'wood',
      currentDim,
      r2: +fit.r2.toFixed(4),
      prediction: predictRange(fit, currentDim + 1, days),
    };
  }
}
