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
          _count: { select: { animals: { where: { isActive: true } } } },
        },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.paddock.count({ where }),
    ]);
    return buildPageFromWindow(data.map((p) => this.conCabezas(p)), total, w);
  }

  /**
   * Añade el conteo real de cabezas (animales con `paddock_id` apuntando aquí).
   *
   * `headCount` de la ocupación era un número escrito a mano al empezar el
   * pastoreo: no se movía cuando entraba o salía un animal, así que a los tres
   * días mentía. Se mantiene expuesto como `headCountDeclarado` porque para los
   * potreros anteriores a esta migración es el único dato que hay.
   */
  private conCabezas<
    T extends { _count: { animals: number }; occupations: Array<{ headCount: number | null }> },
  >(paddock: T) {
    const { _count, ...resto } = paddock;
    return {
      ...resto,
      headCount: _count.animals,
      headCountDeclarado: paddock.occupations[0]?.headCount ?? null,
    };
  }

  async findOne(id: string, organizationId: string) {
    const paddock = await this.prisma.paddock.findFirst({
      where: { id, organizationId, isActive: true },
      include: {
        occupations: { orderBy: { startDate: 'desc' } },
        _count: { select: { animals: { where: { isActive: true } } } },
      },
    });
    if (!paddock) throw new NotFoundException('Potrero no encontrado');
    return this.conCabezas(paddock);
  }

  /** Los animales que hay HOY en el potrero. Es lo que se cuenta al entrar a un lote. */
  async animals(id: string, organizationId: string) {
    await this.findOne(id, organizationId);
    return this.prisma.animal.findMany({
      where: { paddockId: id, organizationId, isActive: true },
      orderBy: [{ officialTag: 'asc' }, { privateTag: 'asc' }],
      select: {
        id: true,
        officialTag: true,
        privateTag: true,
        name: true,
        sex: true,
        breed: true,
        birthDate: true,
        currentWeightKg: true,
      },
    });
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
    const hectares = paddocks.reduce((acc, p) => acc + Number(p.hectares ?? 0), 0);
    const heads = paddocks.reduce((acc, p) => acc + (p.headCount ?? 0), 0);
    const totals = {
      total: paddocks.length,
      available: paddocks.filter((p) => p.status === 'AVAILABLE').length,
      occupied: paddocks.filter((p) => p.status === 'OCCUPIED').length,
      resting: paddocks.filter((p) => p.status === 'RESTING').length,
      hectares,
      // Cabezas contadas de verdad, no declaradas. La carga animal deja de ser
      // una cuenta sobre un número que alguien escribió hace tres semanas.
      heads,
      headsPerHectare: hectares > 0 ? +(heads / hectares).toFixed(2) : null,
    };
    const overgrazed: Array<{
      paddockId: string;
      paddockName: string;
      daysOver: number;
      plannedDays: number;
      headCount: number;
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
          headCount: p.headCount ?? 0,
        });
      }
    }
    return { totals, overgrazed };
  }
}
