import { Injectable, NotFoundException, ForbiddenException } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateFarmDto } from './dto/create-farm.dto';
import {
  resolveListWindow,
  buildPageFromWindow,
  PaginationParams,
} from '../../common/pagination/paginate.util';

@Injectable()
export class FarmsService {
  constructor(private readonly prisma: PrismaService) {}

  private async assertMembership(organizationId: string, userId: string) {
    const member = await this.prisma.organizationUser.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
    });
    if (!member) throw new ForbiddenException('Access denied to this organization');
    return member;
  }

  async create(organizationId: string, userId: string, dto: CreateFarmDto) {
    await this.assertMembership(organizationId, userId);
    return this.prisma.farm.create({ data: { ...dto, organizationId } });
  }

  async findAll(organizationId: string, userId: string, params: PaginationParams = {}) {
    await this.assertMembership(organizationId, userId);
    const where = { organizationId, isActive: true };
    // Sobre uniforme { data, meta }. Sin page/limit → devuelve todo (comportamiento previo,
    // sin take); con ellos → paginación real.
    const w = resolveListWindow(params);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.farm.findMany({
        where,
        include: { _count: { select: { animals: { where: { isActive: true } } } } },
        orderBy: { name: 'asc' },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.farm.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  async findOne(id: string, organizationId: string, userId: string) {
    await this.assertMembership(organizationId, userId);
    const farm = await this.prisma.farm.findFirst({ where: { id, organizationId } });
    if (!farm) throw new NotFoundException('Farm not found');
    return farm;
  }

  async update(id: string, organizationId: string, userId: string, dto: Partial<CreateFarmDto>) {
    // Ata el id al organizationId (findOne lanza NotFound si no pertenece al tenant) → cierra IDOR.
    await this.findOne(id, organizationId, userId);
    return this.prisma.farm.update({ where: { id }, data: dto });
  }
}
