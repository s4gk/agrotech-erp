import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  SAFETY_TAKE,
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';
import { CreatePartnerDto, UpdatePartnerDto, CreateDistributionDto } from './dto/partners.dto';

@Injectable()
export class PartnersService {
  constructor(private readonly prisma: PrismaService) {}

  async list(organizationId: string) {
    const partners = await this.prisma.partner.findMany({
      where: { organizationId },
      orderBy: [{ isActive: 'desc' }, { sharePercent: 'desc' }],
    });
    const totalShare = partners
      .filter((p) => p.isActive)
      .reduce((s, p) => s + Number(p.sharePercent), 0);
    return { partners, totalShare: +totalShare.toFixed(4) };
  }

  async create(organizationId: string, dto: CreatePartnerDto) {
    return this.prisma.$transaction(async (tx) => {
      await this.assertShareWithinLimit(organizationId, dto.sharePercent ?? 0, undefined, tx);
      return tx.partner.create({
        data: {
          organizationId,
          fullName: dto.fullName,
          taxId: dto.taxId,
          email: dto.email,
          phone: dto.phone,
          sharePercent: dto.sharePercent ?? 0,
          role: dto.role,
          joinedAt: dto.joinedAt ? new Date(dto.joinedAt) : undefined,
          notes: dto.notes,
        },
      });
    });
  }

  async update(id: string, organizationId: string, dto: UpdatePartnerDto) {
    return this.prisma.$transaction(async (tx) => {
      const partner = await tx.partner.findFirst({ where: { id, organizationId } });
      if (!partner) throw new NotFoundException('Socio no encontrado');
      if (dto.sharePercent != null) {
        await this.assertShareWithinLimit(organizationId, dto.sharePercent, id, tx);
      }
      return tx.partner.update({
        where: { id },
        data: {
          ...dto,
          joinedAt: dto.joinedAt ? new Date(dto.joinedAt) : undefined,
        },
      });
    });
  }

  async remove(id: string, organizationId: string) {
    const partner = await this.prisma.partner.findFirst({ where: { id, organizationId } });
    if (!partner) throw new NotFoundException('Socio no encontrado');
    return this.prisma.partner.delete({ where: { id } });
  }

  private async assertShareWithinLimit(
    organizationId: string,
    newShare: number,
    excludeId?: string,
    tx: Prisma.TransactionClient = this.prisma,
  ) {
    const others = await tx.partner.findMany({
      where: { organizationId, isActive: true, ...(excludeId ? { id: { not: excludeId } } : {}) },
      select: { sharePercent: true },
    });
    const sum = others.reduce((s, p) => s + Number(p.sharePercent), 0) + newShare;
    if (sum > 100.0001) {
      throw new BadRequestException(
        `La suma de participaciones (${sum.toFixed(2)}%) supera el 100%`,
      );
    }
  }

  // ─── Distribución de utilidades ────────────────────────────────────────────

  async listDistributions(
    organizationId: string,
    params: { page?: number; limit?: number } = {},
  ) {
    const where = { organizationId };
    // Sin page/limit → hasta SAFETY_TAKE registros igual que antes; con ellos → paginación real.
    const w = resolveListWindow(params, SAFETY_TAKE);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.profitDistribution.findMany({
        where,
        orderBy: { periodFrom: 'desc' },
        include: { shares: { orderBy: { amount: 'desc' } } },
        skip: w.skip,
        take: w.take,
      }),
      this.prisma.profitDistribution.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  /** Crea una distribución repartiendo `totalProfit` según el % de cada socio activo. */
  async createDistribution(organizationId: string, dto: CreateDistributionDto) {
    const partners = await this.prisma.partner.findMany({
      where: { organizationId, isActive: true, sharePercent: { gt: 0 } },
    });
    if (partners.length === 0) {
      throw new BadRequestException('No hay socios activos con participación para distribuir');
    }
    const total = dto.totalProfit;

    // Reparto "largest remainder" en centavos: garantiza que Σ amount === totalProfit
    // sin descuadres por redondeo independiente de cada socio.
    const totalCents = Math.round(total * 100);
    const rawShares = partners.map((p) => {
      const exact = (totalCents * Number(p.sharePercent)) / 100; // centavos exactos (float)
      const floorCents = Math.floor(exact);
      return { partner: p, floorCents, remainder: exact - floorCents };
    });

    let distributedCents = rawShares.reduce((s, r) => s + r.floorCents, 0);
    let leftover = totalCents - distributedCents; // centavos residuales a repartir

    // Repartir los centavos sobrantes de a 1 a los de mayor parte fraccionaria.
    const order = [...rawShares].sort((a, b) => b.remainder - a.remainder);
    const extra = new Map<string, number>();
    for (let i = 0; i < order.length && leftover > 0; i++, leftover--) {
      extra.set(order[i].partner.id, 1);
    }

    const shares = rawShares.map((r) => {
      const cents = r.floorCents + (extra.get(r.partner.id) ?? 0);
      return {
        partnerId: r.partner.id,
        partnerName: r.partner.fullName,
        sharePercent: r.partner.sharePercent,
        amount: new Prisma.Decimal(cents).div(100),
      };
    });

    return this.prisma.profitDistribution.create({
      data: {
        organizationId,
        periodLabel: dto.periodLabel,
        periodFrom: new Date(dto.periodFrom),
        periodTo: new Date(dto.periodTo),
        totalProfit: total,
        notes: dto.notes,
        shares: { create: shares },
      },
      include: { shares: { orderBy: { amount: 'desc' } } },
    });
  }

  async removeDistribution(id: string, organizationId: string) {
    const dist = await this.prisma.profitDistribution.findFirst({ where: { id, organizationId } });
    if (!dist) throw new NotFoundException('Distribución no encontrada');
    return this.prisma.profitDistribution.delete({ where: { id } });
  }
}
