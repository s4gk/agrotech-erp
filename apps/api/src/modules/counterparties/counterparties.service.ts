import { Injectable, NotFoundException } from '@nestjs/common';
import { CounterpartyKind, Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  SAFETY_TAKE,
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';
import { CreateCounterpartyDto, UpdateCounterpartyDto } from './dto/counterparty.dto';

@Injectable()
export class CounterpartiesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    organizationId: string,
    params: { kind?: CounterpartyKind; search?: string; page?: number; limit?: number } = {},
  ) {
    const where: Prisma.CounterpartyWhereInput = {
      organizationId,
      isActive: true,
      ...(params.kind
        ? params.kind === CounterpartyKind.BOTH
          ? {}
          : { OR: [{ kind: params.kind }, { kind: CounterpartyKind.BOTH }] }
        : {}),
      ...(params.search
        ? {
            OR: [
              { legalName: { contains: params.search, mode: 'insensitive' } },
              { tradeName: { contains: params.search, mode: 'insensitive' } },
              { taxId: { contains: params.search, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    // Sobre uniforme { data, meta }. Sin page/limit → mismo comportamiento previo
    // (hasta SAFETY_TAKE en una página); con ellos → paginación real.
    const w = resolveListWindow(params, SAFETY_TAKE);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.counterparty.findMany({
        where,
        orderBy: { legalName: 'asc' },
        include: { _count: { select: { sales: true } } },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.counterparty.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  async findOne(id: string, organizationId: string) {
    const c = await this.prisma.counterparty.findFirst({
      where: { id, organizationId, isActive: true },
      include: {
        sales: {
          orderBy: { saleDate: 'desc' },
          take: 20,
          select: {
            id: true,
            saleDate: true,
            saleType: true,
            quantity: true,
            unit: true,
            totalAmount: true,
            invoiceNumber: true,
          },
        },
      },
    });
    if (!c) throw new NotFoundException('Contraparte no encontrada');
    return c;
  }

  async create(organizationId: string, dto: CreateCounterpartyDto) {
    return this.prisma.counterparty.create({
      data: { organizationId, ...dto },
    });
  }

  async update(id: string, organizationId: string, dto: UpdateCounterpartyDto) {
    await this.findOne(id, organizationId);
    return this.prisma.counterparty.update({ where: { id }, data: { ...dto } });
  }

  async remove(id: string, organizationId: string) {
    await this.findOne(id, organizationId);
    return this.prisma.counterparty.update({
      where: { id },
      data: { isActive: false },
    });
  }
}
