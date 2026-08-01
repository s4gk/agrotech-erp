import { Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { CreateMovementDto, UpdateMovementDto } from './dto/finance.dto';

@Injectable()
export class FinanceService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    organizationId: string,
    params: {
      farmId?: string;
      type?: 'INCOME' | 'EXPENSE';
      from?: string;
      to?: string;
      category?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const { page = 1, limit = 50 } = params;
    const where: Prisma.FinancialMovementWhereInput = {
      organizationId,
      ...(params.farmId ? { farmId: params.farmId } : {}),
      ...(params.type ? { type: params.type } : {}),
      ...(params.category ? { category: params.category } : {}),
      ...(params.from || params.to
        ? {
            txDate: {
              ...(params.from ? { gte: new Date(params.from) } : {}),
              ...(params.to ? { lte: new Date(params.to) } : {}),
            },
          }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.financialMovement.findMany({
        where,
        orderBy: { txDate: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
      this.prisma.financialMovement.count({ where }),
    ]);
    return {
      data: items,
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async create(organizationId: string, dto: CreateMovementDto) {
    // Validar que la finca pertenezca a la organización del usuario.
    if (dto.farmId) {
      const farm = await this.prisma.farm.findFirst({
        where: { id: dto.farmId, organizationId },
        select: { id: true },
      });
      if (!farm) throw new NotFoundException('Finca no encontrada');
    }
    return this.prisma.financialMovement.create({
      data: {
        organizationId,
        farmId: dto.farmId,
        type: dto.type,
        category: dto.category,
        amount: dto.amount,
        txDate: new Date(dto.txDate),
        description: dto.description,
        costCenter: dto.costCenter,
        reference: dto.reference,
        receiptUrl: dto.receiptUrl,
      },
    });
  }

  async update(id: string, organizationId: string, dto: UpdateMovementDto) {
    const movement = await this.prisma.financialMovement.findFirst({
      where: { id, organizationId },
    });
    if (!movement) throw new NotFoundException('Movimiento no encontrado');
    return this.prisma.financialMovement.update({
      where: { id },
      data: {
        ...dto,
        txDate: dto.txDate ? new Date(dto.txDate) : undefined,
      },
    });
  }

  async remove(id: string, organizationId: string) {
    const movement = await this.prisma.financialMovement.findFirst({
      where: { id, organizationId },
    });
    if (!movement) throw new NotFoundException('Movimiento no encontrado');
    return this.prisma.financialMovement.delete({ where: { id } });
  }

  async monthlyCashflow(organizationId: string, year: number, farmId?: string) {
    const start = new Date(year, 0, 1);
    const end = new Date(year, 11, 31, 23, 59, 59);
    const movements = await this.prisma.financialMovement.findMany({
      where: {
        organizationId,
        ...(farmId ? { farmId } : {}),
        txDate: { gte: start, lte: end },
      },
      select: { txDate: true, type: true, amount: true, category: true },
    });
    const monthly = Array.from({ length: 12 }, (_, i) => ({
      month: i + 1,
      income: 0,
      expense: 0,
      balance: 0,
    }));
    for (const m of movements) {
      const mIdx = m.txDate.getMonth();
      if (m.type === 'INCOME') monthly[mIdx]!.income += Number(m.amount);
      else monthly[mIdx]!.expense += Number(m.amount);
    }
    let running = 0;
    for (const m of monthly) {
      m.balance = m.income - m.expense;
      running += m.balance;
    }
    return {
      year,
      months: monthly,
      ytdIncome: monthly.reduce((s, m) => s + m.income, 0),
      ytdExpense: monthly.reduce((s, m) => s + m.expense, 0),
      ytdNet: running,
    };
  }

  async categorySummary(
    organizationId: string,
    params: { from?: string; to?: string; farmId?: string } = {},
  ) {
    const where: Prisma.FinancialMovementWhereInput = {
      organizationId,
      ...(params.farmId ? { farmId: params.farmId } : {}),
      ...(params.from || params.to
        ? {
            txDate: {
              ...(params.from ? { gte: new Date(params.from) } : {}),
              ...(params.to ? { lte: new Date(params.to) } : {}),
            },
          }
        : {}),
    };
    const movements = await this.prisma.financialMovement.findMany({
      where,
      select: { type: true, category: true, amount: true },
    });
    const byCategory: Record<string, { income: number; expense: number }> = {};
    for (const m of movements) {
      byCategory[m.category] ??= { income: 0, expense: 0 };
      if (m.type === 'INCOME') byCategory[m.category]!.income += Number(m.amount);
      else byCategory[m.category]!.expense += Number(m.amount);
    }
    return Object.entries(byCategory).map(([category, totals]) => ({
      category,
      income: totals.income,
      expense: totals.expense,
      net: totals.income - totals.expense,
    }));
  }
}
