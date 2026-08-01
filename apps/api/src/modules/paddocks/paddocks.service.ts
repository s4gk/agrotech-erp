import { Injectable, NotFoundException, BadRequestException } from '@nestjs/common';
import { PaddockStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  CreatePaddockDto,
  UpdatePaddockDto,
  StartOccupationDto,
  EndOccupationDto,
} from './dto/paddock.dto';
import {
  resolveListWindow,
  buildPageFromWindow,
  PaginationParams,
} from '../../common/pagination/paginate.util';

@Injectable()
export class PaddocksService {
  constructor(private readonly prisma: PrismaService) {}

  async list(farmId: string, organizationId: string, params: PaginationParams = {}) {
    const where = { farmId, organizationId, isActive: true };
    // Sobre uniforme { data, meta }. Sin page/limit → devuelve todo (comportamiento previo,
    // sin take); con ellos → paginación real.
    const w = resolveListWindow(params);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.paddock.findMany({
        where,
        orderBy: { name: 'asc' },
        include: {
          occupations: {
            where: { actualEndDate: null },
            orderBy: { startDate: 'desc' },
            take: 1,
          },
        },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.paddock.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  async findOne(id: string, organizationId: string) {
    const paddock = await this.prisma.paddock.findFirst({
      where: { id, organizationId, isActive: true },
      include: {
        occupations: { orderBy: { startDate: 'desc' } },
      },
    });
    if (!paddock) throw new NotFoundException('Potrero no encontrado');
    return paddock;
  }

  async create(farmId: string, organizationId: string, dto: CreatePaddockDto) {
    return this.prisma.paddock.create({
      data: {
        farmId,
        organizationId,
        name: dto.name,
        hectares: dto.hectares,
        mainForage: dto.mainForage,
        status: dto.status ?? PaddockStatus.AVAILABLE,
        notes: dto.notes,
      },
    });
  }

  async update(id: string, organizationId: string, dto: UpdatePaddockDto) {
    await this.findOne(id, organizationId);
    return this.prisma.paddock.update({
      where: { id },
      data: { ...dto },
    });
  }

  async remove(id: string, organizationId: string) {
    await this.findOne(id, organizationId);
    return this.prisma.paddock.update({
      where: { id },
      data: { isActive: false, status: PaddockStatus.CLOSED },
    });
  }

  async startOccupation(organizationId: string, dto: StartOccupationDto) {
    const paddock = await this.findOne(dto.paddockId, organizationId);
    if (paddock.status === PaddockStatus.OCCUPIED) {
      throw new BadRequestException('El potrero ya está ocupado');
    }
    const occupation = await this.prisma.paddockOccupation.create({
      data: {
        organizationId,
        paddockId: dto.paddockId,
        startDate: new Date(dto.startDate),
        plannedDays: dto.plannedDays,
        headCount: dto.headCount,
        batchLabel: dto.batchLabel,
        notes: dto.notes,
      },
    });
    await this.prisma.paddock.update({
      where: { id: dto.paddockId },
      data: { status: PaddockStatus.OCCUPIED },
    });
    return occupation;
  }

  async endOccupation(occupationId: string, organizationId: string, dto: EndOccupationDto) {
    const occupation = await this.prisma.paddockOccupation.findFirst({
      where: { id: occupationId, organizationId },
    });
    if (!occupation) throw new NotFoundException('Ocupación no encontrada');
    const updated = await this.prisma.paddockOccupation.update({
      where: { id: occupationId },
      data: {
        actualEndDate: dto.actualEndDate ? new Date(dto.actualEndDate) : new Date(),
        notes: dto.notes ?? occupation.notes,
      },
    });
    await this.prisma.paddock.update({
      where: { id: occupation.paddockId },
      data: { status: PaddockStatus.RESTING },
    });
    return updated;
  }

  async markAvailable(id: string, organizationId: string) {
    await this.findOne(id, organizationId);
    return this.prisma.paddock.update({
      where: { id },
      data: { status: PaddockStatus.AVAILABLE },
    });
  }

  async farmSummary(farmId: string, organizationId: string) {
    // list() devuelve { data, meta }; aquí solo necesitamos el array.
    const { data: paddocks } = await this.list(farmId, organizationId);
    const totals = {
      total: paddocks.length,
      available: paddocks.filter((p) => p.status === 'AVAILABLE').length,
      occupied: paddocks.filter((p) => p.status === 'OCCUPIED').length,
      resting: paddocks.filter((p) => p.status === 'RESTING').length,
      hectares: paddocks.reduce((acc, p) => acc + Number(p.hectares ?? 0), 0),
    };
    const overgrazed: Array<{
      paddockId: string;
      paddockName: string;
      daysOver: number;
      plannedDays: number;
    }> = [];
    const today = new Date();
    for (const p of paddocks) {
      const current = p.occupations[0];
      if (!current) continue;
      const elapsed = Math.floor(
        (today.getTime() - new Date(current.startDate).getTime()) / 86_400_000,
      );
      if (elapsed > current.plannedDays) {
        overgrazed.push({
          paddockId: p.id,
          paddockName: p.name,
          daysOver: elapsed - current.plannedDays,
          plannedDays: current.plannedDays,
        });
      }
    }
    return { totals, overgrazed };
  }
}
