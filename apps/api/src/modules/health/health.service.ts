import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateVaccinationDto } from './dto/create-vaccination.dto';
import { CreateTreatmentDto } from './dto/create-treatment.dto';
import { AnimalEventType } from '@agrotech/shared';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async registerVaccination(organizationId: string, dto: CreateVaccinationDto) {
    const appDate = new Date(dto.applicationDate);

    const events = await this.prisma.$transaction(async (tx) => {
      const out = [];
      for (const animalId of dto.animalIds) {
        const event = await tx.animalEvent.create({
          data: {
            animalId,
            organizationId,
            eventType: AnimalEventType.VACCINATION,
            eventDate: appDate,
            data: {
              vaccine: dto.vaccine,
              lotNumber: dto.lotNumber,
              doseMl: dto.doseMl,
              route: dto.route,
              milkWithholdDays: dto.milkWithholdDays ?? 0,
              meatWithholdDays: dto.meatWithholdDays ?? 0,
              veterinarian: dto.veterinarian,
            },
            notes: dto.notes,
          },
        });

        // Actualizar fechas de retiro en el animal si aplica
        if (dto.milkWithholdDays || dto.meatWithholdDays) {
          const updates: Record<string, Date> = {};
          if (dto.milkWithholdDays) {
            const withholdDate = new Date(appDate);
            withholdDate.setDate(withholdDate.getDate() + dto.milkWithholdDays);
            updates['milkWithholdUntil'] = withholdDate;
          }
          if (dto.meatWithholdDays) {
            const withholdDate = new Date(appDate);
            withholdDate.setDate(withholdDate.getDate() + dto.meatWithholdDays);
            updates['meatWithholdUntil'] = withholdDate;
          }
          await tx.animal.update({ where: { id: animalId }, data: updates });
        }

        out.push(event);
      }
      return out;
    });

    return { registered: events.length, events };
  }

  async registerTreatment(organizationId: string, dto: CreateTreatmentDto) {
    const startDate = new Date(dto.startDate);

    return this.prisma.$transaction(async (tx) => {
      const event = await tx.animalEvent.create({
        data: {
          animalId: dto.animalId,
          organizationId,
          eventType: AnimalEventType.TREATMENT,
          eventDate: startDate,
          data: {
            diagnosis: dto.diagnosis,
            medication: dto.medication,
            doseMl: dto.doseMl,
            route: dto.route,
            durationDays: dto.durationDays,
            milkWithholdDays: dto.milkWithholdDays ?? 0,
            meatWithholdDays: dto.meatWithholdDays ?? 0,
            veterinarian: dto.veterinarian,
          },
          notes: dto.notes,
        },
      });

      // Actualizar retiro en el animal
      const updates: Record<string, Date> = {};
      const endDate = new Date(startDate);
      endDate.setDate(endDate.getDate() + dto.durationDays);

      if (dto.milkWithholdDays) {
        const d = new Date(endDate);
        d.setDate(d.getDate() + dto.milkWithholdDays);
        updates['milkWithholdUntil'] = d;
      }
      if (dto.meatWithholdDays) {
        const d = new Date(endDate);
        d.setDate(d.getDate() + dto.meatWithholdDays);
        updates['meatWithholdUntil'] = d;
      }

      if (Object.keys(updates).length > 0) {
        await tx.animal.update({ where: { id: dto.animalId }, data: updates });
      }

      return event;
    });
  }

  async getHealthHistory(animalId: string, organizationId: string) {
    return this.prisma.animalEvent.findMany({
      where: {
        animalId,
        organizationId,
        eventType: { in: [AnimalEventType.VACCINATION, AnimalEventType.TREATMENT] },
      },
      orderBy: { eventDate: 'desc' },
    });
  }

  // Animales con retiros activos en la organización
  async getActiveWithholds(organizationId: string) {
    const today = new Date();
    return this.prisma.animal.findMany({
      where: {
        organizationId,
        isActive: true,
        OR: [
          { milkWithholdUntil: { gte: today } },
          { meatWithholdUntil: { gte: today } },
        ],
      },
      select: {
        id: true,
        officialTag: true,
        privateTag: true,
        name: true,
        milkWithholdUntil: true,
        meatWithholdUntil: true,
      },
    });
  }
}
