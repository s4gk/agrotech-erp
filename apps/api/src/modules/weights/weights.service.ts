import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateWeightDto } from './dto/create-weight.dto';
import { AnimalEventType } from '@agrotech/shared';
import {
  SAFETY_TAKE,
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';

@Injectable()
export class WeightsService {
  constructor(private readonly prisma: PrismaService) {}

  async registerWeight(
    organizationId: string,
    dto: CreateWeightDto,
    client?: Prisma.TransactionClient,
  ) {
    const weightDate = new Date(dto.weightDate);

    const run = async (tx: Prisma.TransactionClient) => {
      // Pesaje anterior para calcular GMD: el último con eventDate <= weightDate
      // (así un pesaje retroactivo se compara contra el peso que lo precedía).
      const prevWeightEvent = await tx.animalEvent.findFirst({
        where: {
          animalId: dto.animalId,
          organizationId,
          eventType: AnimalEventType.WEIGHT,
          eventDate: { lte: weightDate },
        },
        orderBy: { eventDate: 'desc' },
      });

      // ¿Existe un pesaje posterior? Si lo hay, este es retroactivo y NO debe
      // pisar currentWeightKg/dailyWeightGainKg del animal.
      const laterWeightEvent = await tx.animalEvent.findFirst({
        where: {
          animalId: dto.animalId,
          organizationId,
          eventType: AnimalEventType.WEIGHT,
          eventDate: { gt: weightDate },
        },
        orderBy: { eventDate: 'desc' },
      });

      let gmd: number | null = null;
      if (prevWeightEvent) {
        const prevData = prevWeightEvent.data as { weightKg: number };
        const daysDiff = Math.round(
          (weightDate.getTime() - prevWeightEvent.eventDate.getTime()) / (1000 * 60 * 60 * 24),
        );
        if (daysDiff > 0) {
          gmd = (dto.weightKg - prevData.weightKg) / daysDiff;
        }
      }

      // Registrar el evento de pesaje
      const event = await tx.animalEvent.create({
        data: {
          animalId: dto.animalId,
          organizationId,
          eventType: AnimalEventType.WEIGHT,
          eventDate: weightDate,
          data: {
            weightKg: dto.weightKg,
            bodyConditionScore: dto.bodyConditionScore,
            gmd,
          },
          notes: dto.notes,
        },
      });

      // Solo actualizar peso "actual" del animal si este es el pesaje más reciente.
      if (!laterWeightEvent) {
        await tx.animal.update({
          where: { id: dto.animalId },
          data: {
            currentWeightKg: dto.weightKg,
            ...(gmd !== null && { dailyWeightGainKg: gmd }),
          },
        });
      }

      return {
        event,
        gmd,
        previousWeight: prevWeightEvent
          ? (prevWeightEvent.data as { weightKg: number }).weightKg
          : null,
      };
    };

    if (client) return run(client);
    return this.prisma.$transaction(run);
  }

  async getWeightHistory(
    animalId: string,
    organizationId: string,
    params: { page?: number; limit?: number } = {},
  ) {
    const where = { animalId, organizationId, eventType: AnimalEventType.WEIGHT };
    // Sin page/limit → comportamiento anterior (hasta SAFETY_TAKE, orden por fecha asc).
    // El array se construye en JS con map, por lo que se obtiene el count por separado.
    const w = resolveListWindow(params, SAFETY_TAKE);
    const [events, total] = await this.prisma.$transaction([
      this.prisma.animalEvent.findMany({
        where,
        orderBy: { eventDate: 'asc' },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.animalEvent.count({ where }),
    ]);

    const data = events.map((e) => ({
      id: e.id,
      date: e.eventDate,
      ...(e.data as { weightKg: number; gmd: number | null; bodyConditionScore?: number }),
    }));
    return buildPageFromWindow(data, total, w);
  }

  async getHerdGmdSummary(farmId: string, organizationId: string) {
    const animals = await this.prisma.animal.findMany({
      where: { farmId, organizationId, isActive: true, dailyWeightGainKg: { not: null } },
      select: { dailyWeightGainKg: true, sex: true, femaleStatus: true, maleStatus: true },
    });

    if (animals.length === 0) return { averageGmd: null, count: 0 };

    const total = animals.reduce((sum, a) => sum + Number(a.dailyWeightGainKg ?? 0), 0);
    return {
      averageGmd: +(total / animals.length).toFixed(3),
      count: animals.length,
    };
  }
}
