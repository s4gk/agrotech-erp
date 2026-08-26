// Tests unitarios de ReportsService. El foco: que el periodo comparativo tenga
// la MISMA duración que el periodo consultado, que el saldo inicial del kardex
// acumule lo anterior, y que no se divida por cero en periodos vacíos.
import { Test } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma, PaymentDirection } from '@prisma/client';
import { ReportsService } from './reports.service';
import { ReceivablesService } from '../receivables/receivables.service';
import { PrismaService } from '../../prisma/prisma.service';

type AnyFn = jest.Mock;

function buildPrisma() {
  return {
    financialMovement: { groupBy: jest.fn() as AnyFn },
    sale: { groupBy: jest.fn() as AnyFn },
    purchase: { groupBy: jest.fn() as AnyFn },
    supply: { findFirst: jest.fn() as AnyFn },
    supplyTransaction: {
      aggregate: jest.fn() as AnyFn,
      findMany: jest.fn() as AnyFn,
    },
  };
}

async function createService(prisma: ReturnType<typeof buildPrisma>, receivables = { aging: jest.fn() }) {
  const moduleRef = await Test.createTestingModule({
    providers: [
      ReportsService,
      { provide: PrismaService, useValue: prisma },
      { provide: ReceivablesService, useValue: receivables },
    ],
  }).compile();
  return moduleRef.get(ReportsService);
}

const ORG = 'org1';

const mv = (type: 'INCOME' | 'EXPENSE', category: string, amount: number, count = 1) => ({
  type,
  category,
  _sum: { amount: new Prisma.Decimal(amount) },
  _count: { _all: count },
});

describe('ReportsService', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('incomeStatement', () => {
    it('compara contra un periodo anterior de la misma duración', async () => {
      const prisma = buildPrisma();
      prisma.financialMovement.groupBy.mockResolvedValue([]);
      const service = await createService(prisma);

      // 30 días de enero → el comparativo debe ser diciembre completo, no
      // "el mes anterior" ni una ventana arbitraria.
      const r = await service.incomeStatement(ORG, { from: '2026-01-01', to: '2026-01-30' });
      expect(r.period).toEqual({ from: '2026-01-01', to: '2026-01-30' });
      expect(r.comparedTo.to).toBe('2025-12-31');
      const span = (a: string, b: string) =>
        Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000);
      expect(span(r.comparedTo.from, r.comparedTo.to)).toBe(span(r.period.from, r.period.to));
    });

    it('calcula utilidad, margen y variación contra el periodo previo', async () => {
      const prisma = buildPrisma();
      prisma.financialMovement.groupBy
        .mockResolvedValueOnce([mv('INCOME', 'Leche', 1000, 4), mv('EXPENSE', 'Nómina', 400, 2)])
        .mockResolvedValueOnce([mv('INCOME', 'Leche', 800), mv('EXPENSE', 'Nómina', 500)]);
      const service = await createService(prisma);

      const r = await service.incomeStatement(ORG, { from: '2026-01-01', to: '2026-01-31' });
      expect(r.income.total).toBe(1000);
      expect(r.expense.total).toBe(400);
      expect(r.profit).toBe(600);
      expect(r.priorProfit).toBe(300); // 800 - 500
      expect(r.profitVariation).toBe(300);
      expect(r.marginPercent).toBe(60);
      expect(r.income.lines[0].variation).toBe(200);
      expect(r.income.lines[0].variationPercent).toBe(25);
      expect(r.income.lines[0].sharePercent).toBe(100);
    });

    it('deja la variación porcentual en null cuando no había base previa', async () => {
      const prisma = buildPrisma();
      prisma.financialMovement.groupBy
        .mockResolvedValueOnce([mv('INCOME', 'Nuevo concepto', 500)])
        .mockResolvedValueOnce([]);
      const service = await createService(prisma);

      const r = await service.incomeStatement(ORG, {});
      // No es "+100%": sin base previa el porcentaje es indefinido.
      expect(r.income.lines[0].variationPercent).toBeNull();
      expect(r.income.lines[0].variation).toBe(500);
    });

    it('no divide por cero en un periodo sin ingresos', async () => {
      const prisma = buildPrisma();
      prisma.financialMovement.groupBy
        .mockResolvedValueOnce([mv('EXPENSE', 'Nómina', 400)])
        .mockResolvedValueOnce([]);
      const service = await createService(prisma);

      const r = await service.incomeStatement(ORG, {});
      expect(r.marginPercent).toBeNull();
      expect(r.profit).toBe(-400);
      expect(r.expense.lines[0].sharePercent).toBe(100);
    });

    it('ordena las líneas de mayor a menor importe', async () => {
      const prisma = buildPrisma();
      prisma.financialMovement.groupBy
        .mockResolvedValueOnce([
          mv('EXPENSE', 'Chico', 10),
          mv('EXPENSE', 'Grande', 900),
          mv('EXPENSE', 'Medio', 100),
        ])
        .mockResolvedValueOnce([]);
      const service = await createService(prisma);

      const r = await service.incomeStatement(ORG, {});
      expect(r.expense.lines.map((l) => l.category)).toEqual(['Grande', 'Medio', 'Chico']);
    });

    it('rechaza un rango invertido', async () => {
      const prisma = buildPrisma();
      const service = await createService(prisma);
      await expect(
        service.incomeStatement(ORG, { from: '2026-06-01', to: '2026-01-01' }),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('kardex', () => {
    const supply = {
      id: 's1',
      name: 'Concentrado',
      unit: 'BULTO',
      currentStock: new Prisma.Decimal(50),
      minStock: new Prisma.Decimal(10),
    };
    const tx = (type: 'IN' | 'OUT', quantity: number, unitPrice: number | null = null) => ({
      id: `t${quantity}${type}`,
      txDate: new Date('2026-02-01'),
      type,
      reason: 'x',
      reference: null,
      quantity: new Prisma.Decimal(quantity),
      unitPrice: unitPrice === null ? null : new Prisma.Decimal(unitPrice),
    });

    it('arranca del acumulado anterior, no de cero', async () => {
      const prisma = buildPrisma();
      prisma.supply.findFirst.mockResolvedValue(supply);
      prisma.supplyTransaction.aggregate
        .mockResolvedValueOnce({ _sum: { quantity: new Prisma.Decimal(300) } }) // entradas previas
        .mockResolvedValueOnce({ _sum: { quantity: new Prisma.Decimal(220) } }); // salidas previas
      prisma.supplyTransaction.findMany.mockResolvedValue([]);
      const service = await createService(prisma);

      const r = await service.kardex(ORG, { supplyId: 's1', from: '2026-02-01' });
      expect(r.openingBalance).toBe(80);
      expect(r.closingBalance).toBe(80);
    });

    it('lleva el saldo corrido movimiento a movimiento', async () => {
      const prisma = buildPrisma();
      prisma.supply.findFirst.mockResolvedValue(supply);
      prisma.supplyTransaction.aggregate
        .mockResolvedValueOnce({ _sum: { quantity: new Prisma.Decimal(0) } })
        .mockResolvedValueOnce({ _sum: { quantity: new Prisma.Decimal(0) } });
      prisma.supplyTransaction.findMany.mockResolvedValue([
        tx('IN', 100, 5),
        tx('OUT', 30),
        tx('IN', 10, 6),
      ]);
      const service = await createService(prisma);

      const r = await service.kardex(ORG, { supplyId: 's1' });
      expect(r.rows.map((x) => x.balance)).toEqual([100, 70, 80]);
      expect(r.totalIn).toBe(110);
      expect(r.totalOut).toBe(30);
      expect(r.closingBalance).toBe(80);
      expect(r.rows[0].value).toBe(500); // 100 × 5
      expect(r.rows[1].value).toBeNull(); // sin precio no se inventa un valor
    });

    it('rechaza un insumo de otra organización', async () => {
      const prisma = buildPrisma();
      prisma.supply.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);
      await expect(service.kardex(ORG, { supplyId: 'ajeno' })).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });
  });

  describe('aging', () => {
    it('delega en ReceivablesService sin recalcular nada', async () => {
      const prisma = buildPrisma();
      const receivables = { aging: jest.fn().mockResolvedValue({ totals: {} }) };
      const service = await createService(prisma, receivables);

      await service.aging(ORG, PaymentDirection.OUTBOUND, 'f1');
      expect(receivables.aging).toHaveBeenCalledWith(ORG, {
        direction: PaymentDirection.OUTBOUND,
        farmId: 'f1',
      });
    });
  });

  describe('taxSummary', () => {
    const line = (rate: number, base: number, tax: number, count = 1) => ({
      taxRate: new Prisma.Decimal(rate),
      _sum: {
        subtotal: new Prisma.Decimal(base),
        taxAmount: new Prisma.Decimal(tax),
        totalAmount: new Prisma.Decimal(base + tax),
      },
      _count: { _all: count },
    });

    it('liquida generado menos descontable y lo marca como a pagar', async () => {
      const prisma = buildPrisma();
      prisma.sale.groupBy.mockResolvedValue([line(19, 1000, 190, 3), line(0, 500, 0, 2)]);
      prisma.purchase.groupBy.mockResolvedValue([line(19, 400, 76, 1)]);
      const service = await createService(prisma);

      const r = await service.taxSummary(ORG, {});
      expect(r.generated.tax).toBe(190);
      expect(r.generated.base).toBe(1500);
      expect(r.generated.documentCount).toBe(5);
      expect(r.deductible.tax).toBe(76);
      expect(r.balance).toBe(114);
      expect(r.balanceLabel).toBe('A pagar');
    });

    it('marca saldo a favor cuando el descontable supera al generado', async () => {
      const prisma = buildPrisma();
      prisma.sale.groupBy.mockResolvedValue([line(5, 100, 5)]);
      prisma.purchase.groupBy.mockResolvedValue([line(19, 1000, 190)]);
      const service = await createService(prisma);

      const r = await service.taxSummary(ORG, {});
      expect(r.balance).toBe(-185);
      expect(r.balanceLabel).toBe('Saldo a favor');
    });

    it('ordena las tarifas de menor a mayor', async () => {
      const prisma = buildPrisma();
      prisma.sale.groupBy.mockResolvedValue([line(19, 1, 0), line(0, 1, 0), line(5, 1, 0)]);
      prisma.purchase.groupBy.mockResolvedValue([]);
      const service = await createService(prisma);

      const r = await service.taxSummary(ORG, {});
      expect(r.generated.lines.map((l) => l.taxRate)).toEqual([0, 5, 19]);
    });

    it('solo cuenta compras confirmadas: un borrador no da derecho a descuento', async () => {
      const prisma = buildPrisma();
      prisma.sale.groupBy.mockResolvedValue([]);
      prisma.purchase.groupBy.mockResolvedValue([]);
      const service = await createService(prisma);

      await service.taxSummary(ORG, {});
      const where = prisma.purchase.groupBy.mock.calls[0][0].where;
      expect(where.status).toBe('CONFIRMED');
    });

    it('devuelve ceros sin documentos, sin romperse', async () => {
      const prisma = buildPrisma();
      prisma.sale.groupBy.mockResolvedValue([]);
      prisma.purchase.groupBy.mockResolvedValue([]);
      const service = await createService(prisma);

      const r = await service.taxSummary(ORG, {});
      expect(r.generated.tax).toBe(0);
      expect(r.deductible.tax).toBe(0);
      expect(r.balance).toBe(0);
      expect(r.generated.lines).toEqual([]);
    });
  });
});
