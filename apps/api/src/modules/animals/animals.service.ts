import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateAnimalDto } from './dto/create-animal.dto';
import { QueryAnimalsDto } from './dto/query-animals.dto';
import { AnimalSex, FemaleAnimalStatus, MaleAnimalStatus } from '@agrotech/shared';

@Injectable()
export class AnimalsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(farmId: string, organizationId: string, dto: CreateAnimalDto) {
    await this.assertFarmAccess(farmId, organizationId);

    const initialStatus = this.getInitialStatus(dto.sex);

    return this.prisma.animal.create({
      data: {
        ...dto,
        birthDate: dto.birthDate ? new Date(dto.birthDate) : undefined,
        farmId,
        organizationId,
        femaleStatus: dto.sex === AnimalSex.FEMALE
          ? (dto.femaleStatus ?? initialStatus as FemaleAnimalStatus)
          : undefined,
        maleStatus: dto.sex === AnimalSex.MALE
          ? (dto.maleStatus ?? initialStatus as MaleAnimalStatus)
          : undefined,
      },
    });
  }

  async findAll(farmId: string, organizationId: string, query: QueryAnimalsDto) {
    await this.assertFarmAccess(farmId, organizationId);

    const { page = 1, limit = 50, search, sex, status } = query;
    const skip = (page - 1) * limit;

    const where: Prisma.AnimalWhereInput = {
      farmId,
      organizationId,
      isActive: true,
      ...(sex && { sex }),
      ...(status && {
        OR: [
          { femaleStatus: status as FemaleAnimalStatus },
          { maleStatus: status as MaleAnimalStatus },
        ],
      }),
      ...(search && {
        OR: [
          { officialTag: { contains: search, mode: 'insensitive' } },
          { privateTag: { contains: search, mode: 'insensitive' } },
          { name: { contains: search, mode: 'insensitive' } },
        ],
      }),
    };

    const [data, total] = await Promise.all([
      this.prisma.animal.findMany({
        where,
        skip,
        take: limit,
        orderBy: { createdAt: 'desc' },
        include: {
          sire: { select: { id: true, name: true, officialTag: true } },
          dam: { select: { id: true, name: true, officialTag: true } },
          _count: { select: { events: true } },
        },
      }),
      this.prisma.animal.count({ where }),
    ]);

    return {
      data,
      meta: {
        total,
        page,
        limit,
        totalPages: Math.ceil(total / limit),
        hasNextPage: page * limit < total,
        hasPreviousPage: page > 1,
      },
    };
  }

  async findOne(id: string, organizationId: string) {
    const animal = await this.prisma.animal.findFirst({
      where: { id, organizationId, isActive: true },
      include: {
        sire: { select: { id: true, name: true, officialTag: true, breed: true } },
        dam: { select: { id: true, name: true, officialTag: true, breed: true } },
        photos: true,
        events: {
          orderBy: { eventDate: 'desc' },
          take: 50,
        },
      },
    });

    if (!animal) throw new NotFoundException('Animal not found');
    return animal;
  }

  async update(id: string, organizationId: string, dto: Partial<CreateAnimalDto>) {
    await this.findOne(id, organizationId);

    return this.prisma.animal.update({
      where: { id },
      data: {
        ...dto,
        birthDate: dto.birthDate ? new Date(dto.birthDate) : undefined,
      },
    });
  }

  async softDelete(id: string, organizationId: string) {
    await this.findOne(id, organizationId);
    return this.prisma.animal.update({
      where: { id },
      data: { isActive: false },
    });
  }

  // Recalcula el estado del animal según su último evento reproductivo
  async recalculateStatus(animalId: string, organizationId: string) {
    const animal = await this.prisma.animal.findFirst({
      where: { id: animalId, organizationId },
    });
    if (!animal) return;

    const lastEvent = await this.prisma.animalEvent.findFirst({
      where: { animalId },
      orderBy: { eventDate: 'desc' },
    });

    if (!lastEvent || animal.sex !== AnimalSex.FEMALE) return;

    const statusMap: Record<string, FemaleAnimalStatus> = {
      BIRTH: FemaleAnimalStatus.RECIEN_PARIDA,
      INSEMINATION: FemaleAnimalStatus.SERVIDA,
      NATURAL_MATING: FemaleAnimalStatus.SERVIDA,
      PREGNANCY_DIAGNOSIS: FemaleAnimalStatus.PRENADA_CONFIRMADA,
      DRYING: FemaleAnimalStatus.HORRA_SECA,
    };

    const newStatus = statusMap[lastEvent.eventType];
    if (newStatus) {
      await this.prisma.animal.update({
        where: { id: animalId },
        data: { femaleStatus: newStatus },
      });
    }
  }

  private async assertFarmAccess(farmId: string, organizationId: string) {
    const farm = await this.prisma.farm.findFirst({
      where: { id: farmId, organizationId },
    });
    if (!farm) throw new ForbiddenException('Farm not found or access denied');
  }

  private getInitialStatus(sex: AnimalSex): FemaleAnimalStatus | MaleAnimalStatus {
    return sex === AnimalSex.FEMALE
      ? FemaleAnimalStatus.TERNERA
      : MaleAnimalStatus.TERNERO;
  }
}
