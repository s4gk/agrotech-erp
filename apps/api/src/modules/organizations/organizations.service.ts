import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateOrganizationDto } from './dto/create-organization.dto';
import { UserRole, getCountryProfile } from '@agrotech/shared';
import {
  resolveListWindow,
  buildPageFromWindow,
  PaginationParams,
} from '../../common/pagination/paginate.util';

@Injectable()
export class OrganizationsService {
  constructor(private readonly prisma: PrismaService) {}

  async create(userId: string, dto: CreateOrganizationDto) {
    return this.prisma.$transaction(async (tx: Prisma.TransactionClient) => {
      // La moneda se deriva del país (no hardcodear COP para EC/PE/MX)
      const org = await tx.organization.create({
        data: { ...dto, currency: getCountryProfile(dto.country).currency },
      });

      // El creador de la organización es automáticamente OWNER
      await tx.organizationUser.create({
        data: { organizationId: org.id, userId, role: UserRole.OWNER },
      });

      return org;
    });
  }

  async findAllForUser(userId: string, params: PaginationParams = {}) {
    const where = { userId };
    // Sobre uniforme { data, meta }. Sin page/limit → devuelve todo (comportamiento previo,
    // sin take); con ellos → paginación real.
    const w = resolveListWindow(params);
    const [memberships, total] = await this.prisma.$transaction([
      this.prisma.organizationUser.findMany({
        where,
        include: { organization: { include: { _count: { select: { farms: true } } } } },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.organizationUser.count({ where }),
    ]);

    const data = memberships.map((m: typeof memberships[number]) => ({
      ...m.organization,
      role: m.role,
    }));
    return buildPageFromWindow(data, total, w);
  }

  async findOne(id: string, userId: string) {
    const membership = await this.prisma.organizationUser.findUnique({
      where: { organizationId_userId: { organizationId: id, userId } },
      include: { organization: true },
    });

    if (!membership) throw new NotFoundException('Organization not found');
    return { ...membership.organization, role: membership.role };
  }
}
