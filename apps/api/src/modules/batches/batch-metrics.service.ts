import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { BatchType, FemaleAnimalStatus, LactationStatus } from '@agrotech/shared';

const DAY_MS = 1000 * 60 * 60 * 24;
function daysSince(d: Date): number {
  return Math.floor((Date.now() - d.getTime()) / DAY_MS);
}

@Injectable()
export class BatchMetricsService {
  constructor(private readonly prisma: PrismaService) {}

  async metrics(organizationId: string, batchId: string) {
    const batch = await this.prisma.animalBatch.findFirst({
      where: { id: batchId, organizationId },
      include: {
        memberships: {
          where: { leftAt: null },
          include: {
            animal: {
              select: {
                id: true,
                sex: true,
                birthDate: true,
                currentWeightKg: true,
                dailyWeightGainKg: true,
                femaleStatus: true,
                milkWithholdUntil: true,
                meatWithholdUntil: true,
              },
            },
          },
        },
      },
    });
    if (!batch) throw new NotFoundException('Lote no encontrado');

    const animals = batch.memberships.map((m) => m.animal);
    const headCount = animals.length;

    // ── Comunes ──
    const weights = animals.map((a) => (a.currentWeightKg != null ? Number(a.currentWeightKg) : null)).filter((w): w is number => w != null);
    const avgWeightKg = weights.length ? +(weights.reduce((s, w) => s + w, 0) / weights.length).toFixed(2) : null;
    const mean = avgWeightKg ?? 0;
    const sd = weights.length ? Math.sqrt(weights.reduce((s, w) => s + (w - mean) ** 2, 0) / weights.length) : 0;
    const uniformityCv = mean > 0 ? +((sd / mean) * 100).toFixed(2) : null;

    const gmds = animals.map((a) => (a.dailyWeightGainKg != null ? Number(a.dailyWeightGainKg) : null)).filter((g): g is number => g != null);
    const avgGmd = gmds.length ? +(gmds.reduce((s, g) => s + g, 0) / gmds.length).toFixed(3) : null;

    const now = new Date();
    const withholdActive = animals.filter(
      (a) => (a.milkWithholdUntil && a.milkWithholdUntil > now) || (a.meatWithholdUntil && a.meatWithholdUntil > now),
    ).length;

    const common = {
      headCount,
      avgWeightKg,
      uniformityCv,
      avgGmd,
      withholdActive,
      batchAgeDays: daysSince(batch.createdAt),
    };

    const typeMetrics = await this.byType(organizationId, batch, animals, avgWeightKg, avgGmd);
    return { batch: { id: batch.id, code: batch.code, batchType: batch.batchType }, common, ...typeMetrics };
  }

  private async byType(
    organizationId: string,
    batch: any,
    animals: any[],
    avgWeightKg: number | null,
    avgGmd: number | null,
  ) {
    switch (batch.batchType as BatchType) {
      case BatchType.FATTENING: {
        let projectedFinishDays: number | null = null;
        let projectedFinishDate: string | null = null;
        if (batch.targetWeightKg && avgWeightKg != null && avgGmd && avgGmd > 0) {
          const remaining = Number(batch.targetWeightKg) - avgWeightKg;
          if (remaining > 0) {
            projectedFinishDays = Math.ceil(remaining / avgGmd);
            projectedFinishDate = new Date(Date.now() + projectedFinishDays * DAY_MS)
              .toISOString()
              .slice(0, 10);
          } else {
            projectedFinishDays = 0;
            projectedFinishDate = new Date().toISOString().slice(0, 10);
          }
        }
        return {
          fattening: {
            targetWeightKg: batch.targetWeightKg ? Number(batch.targetWeightKg) : null,
            avgWeightKg,
            avgGmd,
            projectedFinishDays,
            projectedFinishDate,
            readyForSale: projectedFinishDays === 0,
          },
        };
      }

      case BatchType.REPRODUCTIVE: {
        const females = animals.filter((a) => a.sex === 'FEMALE');
        const pregnant = females.filter(
          (a) =>
            a.femaleStatus === FemaleAnimalStatus.PRENADA_CONFIRMADA ||
            a.femaleStatus === FemaleAnimalStatus.GESTANTE_AVANZADA,
        ).length;
        const served = females.filter((a) => a.femaleStatus === FemaleAnimalStatus.SERVIDA).length;
        const empty = females.filter((a) => a.femaleStatus === FemaleAnimalStatus.VACIA).length;
        return {
          reproductive: {
            females: females.length,
            pregnant,
            served,
            empty,
            pregnancyRatePct: females.length ? +((pregnant / females.length) * 100).toFixed(1) : 0,
            serviceWindow: { start: batch.serviceStart, end: batch.serviceEnd },
          },
        };
      }

      case BatchType.MILKING: {
        const ids = animals.map((a) => a.id);
        const lactations = await this.prisma.lactation.findMany({
          where: { organizationId, animalId: { in: ids }, status: LactationStatus.LACTATING },
          select: { calvingDate: true, peakLiters: true },
        });
        const dims = lactations.map((l) => Math.max(0, daysSince(l.calvingDate)));
        const avgDim = dims.length ? Math.round(dims.reduce((a, b) => a + b, 0) / dims.length) : 0;
        const dry = animals.filter((a) => a.femaleStatus === FemaleAnimalStatus.HORRA_SECA).length;
        return {
          milking: {
            lactating: lactations.length,
            dry,
            avgDim,
          },
        };
      }

      case BatchType.SANITARY: {
        const now = new Date();
        const underWithhold = animals.filter(
          (a) => (a.milkWithholdUntil && a.milkWithholdUntil > now) || (a.meatWithholdUntil && a.meatWithholdUntil > now),
        ).length;
        return {
          sanitary: {
            protocol: batch.protocol,
            underTreatment: animals.length,
            underWithhold,
            daysInProtocol: daysSince(batch.createdAt),
          },
        };
      }

      case BatchType.QUARANTINE: {
        const daysElapsed = daysSince(batch.createdAt);
        const minDays = batch.minQuarantineDays ?? 0;
        const daysRemaining = Math.max(0, minDays - daysElapsed);
        return {
          quarantine: {
            minQuarantineDays: minDays,
            daysElapsed,
            daysRemaining,
            releaseDate: batch.releaseDate,
            releaseReady: daysRemaining === 0,
            overdue: batch.releaseDate ? new Date(batch.releaseDate) < new Date() : false,
          },
        };
      }

      default:
        return {};
    }
  }

  /** Comparativa de lotes de una finca (dashboard). */
  async dashboard(organizationId: string, farmId: string) {
    const batches = await this.prisma.animalBatch.findMany({
      where: { organizationId, farmId, status: 'ACTIVE' },
      select: {
        id: true,
        code: true,
        name: true,
        batchType: true,
        headCount: true,
        avgWeightKg: true,
        targetWeightKg: true,
      },
      orderBy: { batchType: 'asc' },
    });
    return batches.map((b) => ({
      ...b,
      avgWeightKg: b.avgWeightKg != null ? Number(b.avgWeightKg) : null,
      targetWeightKg: b.targetWeightKg != null ? Number(b.targetWeightKg) : null,
    }));
  }
}
