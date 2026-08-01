import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { LactationService } from './lactation.service';
import { PricingService } from './pricing.service';
import { settleQuality, QualityInput } from './lib/quality-pricing';
import { fpcm } from './lib/lactation-curve';
import { TankReadingDto, QualityTestDto, SettleQualityDto } from './dto/milk.dto';

@Injectable()
export class QualityService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly lactations: LactationService,
    private readonly pricing: PricingService,
  ) {}

  /** Registra una lectura de tanque y devuelve la liquidación de calidad estimada. */
  async registerTankReading(organizationId: string, dto: TankReadingDto, createdById?: string) {
    const reading = await this.prisma.bulkTankReading.create({
      data: {
        organizationId,
        farmId: dto.farmId,
        tankId: dto.tankId,
        readingAt: new Date(dto.readingAt),
        shift: dto.shift,
        volumeLiters: dto.volumeLiters,
        temperatureC: dto.temperatureC,
        fatPct: dto.fatPct,
        proteinPct: dto.proteinPct,
        sccThousands: dto.sccThousands,
        cbtThousands: dto.cbtThousands,
        lactosePct: dto.lactosePct,
        totalSolidsPct: dto.totalSolidsPct,
        freezingPoint: dto.freezingPoint,
        source: dto.source,
        notes: dto.notes,
        createdById,
      },
    });

    const rules = await this.pricing.getRules(organizationId);
    const settlement = settleQuality(
      dto.volumeLiters,
      {
        fatPct: dto.fatPct,
        proteinPct: dto.proteinPct,
        sccThousands: dto.sccThousands,
        cbtThousands: dto.cbtThousands,
        temperatureC: dto.temperatureC,
        freezingPoint: dto.freezingPoint,
      },
      rules,
    );

    return { reading, settlement };
  }

  /** Prueba de calidad individual (control lechero). Calcula FPCM si hay datos. */
  async registerTest(organizationId: string, dto: QualityTestDto) {
    const lactation = await this.lactations.getActive(organizationId, dto.animalId);

    let fpcmValue: number | null = null;
    if (dto.fatPct != null && dto.proteinPct != null) {
      // Producción del día de muestreo (si existe) para corregir
      const daily = await this.prisma.milkDailyByAnimal.findFirst({
        where: { organizationId, animalId: dto.animalId },
        orderBy: { day: 'desc' },
      });
      if (daily) fpcmValue = fpcm(Number(daily.totalLiters), dto.fatPct, dto.proteinPct);
    }

    return this.prisma.milkQualityTest.create({
      data: {
        organizationId,
        animalId: dto.animalId,
        lactationId: lactation?.id ?? null,
        sampleDate: new Date(dto.sampleDate),
        fatPct: dto.fatPct,
        proteinPct: dto.proteinPct,
        sccThousands: dto.sccThousands,
        lactosePct: dto.lactosePct,
        ureaMgDl: dto.ureaMgDl,
        fpcm: fpcmValue,
        notes: dto.notes,
      },
    });
  }

  /** Previsualiza la liquidación sin persistir (simulador), con las reglas de la org. */
  async preview(organizationId: string, dto: SettleQualityDto) {
    const q: QualityInput = {
      fatPct: dto.fatPct,
      proteinPct: dto.proteinPct,
      sccThousands: dto.sccThousands,
      cbtThousands: dto.cbtThousands,
      temperatureC: dto.temperatureC,
      freezingPoint: dto.freezingPoint,
    };
    const rules = await this.pricing.getRules(organizationId);
    return { rules, settlement: settleQuality(dto.volumeLiters, q, rules) };
  }

  /** Tendencia de calidad del tanque (grasa/proteína/RCS/temperatura). */
  async getTrend(organizationId: string, farmId: string, from?: string, to?: string) {
    const readings = await this.prisma.bulkTankReading.findMany({
      where: {
        organizationId,
        farmId,
        ...(from || to
          ? { readingAt: { ...(from && { gte: new Date(from) }), ...(to && { lte: new Date(to) }) } }
          : {}),
      },
      orderBy: { readingAt: 'asc' },
      select: {
        readingAt: true,
        fatPct: true,
        proteinPct: true,
        sccThousands: true,
        cbtThousands: true,
        temperatureC: true,
        volumeLiters: true,
      },
    });
    return readings.map((r) => ({
      date: r.readingAt.toISOString().slice(0, 10),
      fatPct: r.fatPct != null ? Number(r.fatPct) : null,
      proteinPct: r.proteinPct != null ? Number(r.proteinPct) : null,
      sccThousands: r.sccThousands,
      cbtThousands: r.cbtThousands,
      temperatureC: r.temperatureC != null ? Number(r.temperatureC) : null,
      volumeLiters: Number(r.volumeLiters),
    }));
  }
}
