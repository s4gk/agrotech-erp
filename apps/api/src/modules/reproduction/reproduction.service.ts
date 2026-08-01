import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  SAFETY_TAKE,
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';
import {
  CreateReproductiveEventDto,
  ReproductiveEventType,
} from './dto/create-reproductive-event.dto';
import { AnimalEventType, FemaleAnimalStatus } from '@agrotech/shared';

@Injectable()
export class ReproductionService {
  constructor(private readonly prisma: PrismaService) {}

  async registerEvent(organizationId: string, dto: CreateReproductiveEventDto) {
    const eventDate = new Date(dto.eventDate);
    const nestjsEventType = this.mapToAnimalEventType(dto.eventType);

    // Validar pertenencia (IDOR): el animal debe ser de la organización del usuario.
    // Sin esto, con un UUID ajeno se podía mutar el estado reproductivo y hasta
    // crear crías sobre animales de otro tenant.
    const animal = await this.prisma.animal.findFirst({
      where: { id: dto.animalId, organizationId },
      select: { id: true, farmId: true },
    });
    if (!animal) throw new NotFoundException('Animal no encontrado');

    // Atómico: evento + cambio de estado + crías (si es parto) en una transacción.
    return this.prisma.$transaction(async (tx) => {
      const event = await tx.animalEvent.create({
        data: {
          animalId: dto.animalId,
          organizationId,
          eventType: nestjsEventType,
          eventDate,
          data: {
            eventSubtype: dto.eventType,
            sireReference: dto.sireReference,
            technician: dto.technician,
            pregnancyConfirmed: dto.pregnancyConfirmed,
            diagnosisMethod: dto.diagnosisMethod,
            birthType: dto.birthType,
            calves: dto.calves,
          },
          notes: dto.notes,
        },
      });

      await this.updateAnimalReproductiveStatus(tx, dto.animalId, dto.eventType);

      if (dto.eventType === ReproductiveEventType.BIRTH && dto.calves?.length) {
        await Promise.all(
          dto.calves.map((calf) =>
            tx.animal.create({
              data: {
                farmId: animal.farmId,
                organizationId,
                sex: calf.sex === 'MALE' ? 'MALE' : 'FEMALE',
                damId: dto.animalId,
                currentWeightKg: calf.weightKg,
                birthDate: eventDate,
                femaleStatus: calf.sex === 'FEMALE' ? FemaleAnimalStatus.TERNERA : undefined,
                maleStatus: calf.sex === 'MALE' ? 'TERNERO' : undefined,
              },
            }),
          ),
        );
      }

      return event;
    });
  }

  async getReproductiveHistory(
    animalId: string,
    organizationId: string,
    params: { page?: number; limit?: number } = {},
  ) {
    const where = {
      animalId,
      organizationId,
      eventType: {
        in: [
          AnimalEventType.HEAT,
          AnimalEventType.INSEMINATION,
          AnimalEventType.NATURAL_MATING,
          AnimalEventType.PREGNANCY_DIAGNOSIS,
          AnimalEventType.BIRTH,
          AnimalEventType.DRYING,
        ],
      },
    };
    // Sin page/limit → comportamiento anterior (hasta SAFETY_TAKE, orden por fecha desc).
    const w = resolveListWindow(params, SAFETY_TAKE);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.animalEvent.findMany({
        where,
        orderBy: { eventDate: 'desc' },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.animalEvent.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  // KPIs reproductivos del hato
  async getReproductiveKpis(farmId: string, organizationId: string) {
    const animals = await this.prisma.animal.findMany({
      where: { farmId, organizationId, isActive: true, sex: 'FEMALE' },
      include: {
        events: {
          where: {
            eventType: {
              in: [AnimalEventType.BIRTH, AnimalEventType.INSEMINATION, AnimalEventType.PREGNANCY_DIAGNOSIS],
            },
          },
          orderBy: { eventDate: 'asc' },
        },
      },
    });

    const iepValues: number[] = [];
    const openDaysValues: number[] = [];
    let servedCount = 0;
    let pregnantOnFirstService = 0;

    for (const animal of animals) {
      const births = animal.events.filter((e) => e.eventType === AnimalEventType.BIRTH);
      const inseminations = animal.events.filter(
        (e) => e.eventType === AnimalEventType.INSEMINATION,
      );
      const pregnancies = animal.events.filter(
        (e) =>
          e.eventType === AnimalEventType.PREGNANCY_DIAGNOSIS &&
          (e.data as { pregnancyConfirmed: boolean }).pregnancyConfirmed,
      );

      // Calcular IEP entre partos consecutivos
      for (let i = 1; i < births.length; i++) {
        const prev = births[i - 1]!;
        const curr = births[i]!;
        const days = Math.round(
          (curr.eventDate.getTime() - prev.eventDate.getTime()) / (1000 * 60 * 60 * 24),
        );
        if (days > 200 && days < 700) iepValues.push(days);
      }

      // Calcular días abiertos (entre parto y primer diagnóstico positivo)
      if (births.length > 0 && pregnancies.length > 0) {
        const lastBirth = births[births.length - 1]!;
        const nextPregnancy = pregnancies.find((p) => p.eventDate > lastBirth.eventDate);
        if (nextPregnancy) {
          const openDays = Math.round(
            (nextPregnancy.eventDate.getTime() - lastBirth.eventDate.getTime()) /
              (1000 * 60 * 60 * 24),
          );
          if (openDays > 0 && openDays < 400) openDaysValues.push(openDays);
        }
      }

      // Tasa de preñez al primer servicio
      if (inseminations.length > 0) {
        servedCount++;
        const firstIns = inseminations[0]!;
        const confirmedAfterFirst = pregnancies.find(
          (p) => p.eventDate >= firstIns.eventDate,
        );
        if (confirmedAfterFirst) pregnantOnFirstService++;
      }
    }

    const avg = (arr: number[]) =>
      arr.length > 0 ? +(arr.reduce((s, v) => s + v, 0) / arr.length).toFixed(1) : null;

    return {
      iepDays: avg(iepValues),
      openDays: avg(openDaysValues),
      pregnancyRateFirstService:
        servedCount > 0 ? +((pregnantOnFirstService / servedCount) * 100).toFixed(1) : null,
      reproductiveEfficiency:
        iepValues.length > 0 ? +((365 / avg(iepValues)!) * 100).toFixed(1) : null,
      animalsAnalyzed: animals.length,
    };
  }

  private async updateAnimalReproductiveStatus(
    tx: Prisma.TransactionClient,
    animalId: string,
    eventType: ReproductiveEventType,
  ) {
    const statusMap: Partial<Record<ReproductiveEventType, FemaleAnimalStatus>> = {
      [ReproductiveEventType.INSEMINATION]: FemaleAnimalStatus.SERVIDA,
      [ReproductiveEventType.NATURAL_MATING]: FemaleAnimalStatus.SERVIDA,
      [ReproductiveEventType.PREGNANCY_DIAGNOSIS]: FemaleAnimalStatus.PRENADA_CONFIRMADA,
      [ReproductiveEventType.BIRTH]: FemaleAnimalStatus.RECIEN_PARIDA,
      [ReproductiveEventType.DRYING]: FemaleAnimalStatus.HORRA_SECA,
    };

    const newStatus = statusMap[eventType];
    if (newStatus) {
      await tx.animal.update({
        where: { id: animalId },
        data: { femaleStatus: newStatus },
      });
    }
  }

  private mapToAnimalEventType(type: ReproductiveEventType): AnimalEventType {
    const map: Record<ReproductiveEventType, AnimalEventType> = {
      [ReproductiveEventType.HEAT]: AnimalEventType.HEAT,
      [ReproductiveEventType.INSEMINATION]: AnimalEventType.INSEMINATION,
      [ReproductiveEventType.NATURAL_MATING]: AnimalEventType.NATURAL_MATING,
      [ReproductiveEventType.PREGNANCY_DIAGNOSIS]: AnimalEventType.PREGNANCY_DIAGNOSIS,
      [ReproductiveEventType.BIRTH]: AnimalEventType.BIRTH,
      [ReproductiveEventType.DRYING]: AnimalEventType.DRYING,
    };
    return map[type];
  }
}
