// Tests unitarios de SalesService con PrismaService mockeado. $transaction se mockea
// ejecutando el callback con un `tx` mock para verificar el orquestado de create.
import { Test } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { SaleType } from '@prisma/client';
import { SalesService } from './sales.service';
import { PrismaService } from '../../prisma/prisma.service';

type AnyFn = jest.Mock;

function buildPrisma() {
  return {
    sale: {
      findFirst: jest.fn() as AnyFn,
      findMany: jest.fn() as AnyFn,
      create: jest.fn() as AnyFn,
      delete: jest.fn() as AnyFn,
      groupBy: jest.fn() as AnyFn,
    },
    farm: { findFirst: jest.fn() as AnyFn },
    animal: { findMany: jest.fn() as AnyFn, updateMany: jest.fn() as AnyFn },
    animalEvent: { create: jest.fn() as AnyFn },
    financialMovement: { create: jest.fn() as AnyFn, aggregate: jest.fn() as AnyFn },
    saleItem: { count: jest.fn() as AnyFn },
    $transaction: jest.fn() as AnyFn,
  };
}

async function createService(prisma: ReturnType<typeof buildPrisma>) {
  const moduleRef = await Test.createTestingModule({
    providers: [SalesService, { provide: PrismaService, useValue: prisma }],
  }).compile();
  return moduleRef.get(SalesService);
}

const ORG = 'org1';

describe('SalesService', () => {
  describe('findOne (scoping/IDOR)', () => {
    it('filtra por organizationId y lanza NotFound si no existe en la org', async () => {
      const prisma = buildPrisma();
      prisma.sale.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);

      await expect(service.findOne('s1', ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.sale.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 's1', organizationId: ORG } }),
      );
    });

    it('devuelve la venta si pertenece a la org', async () => {
      const prisma = buildPrisma();
      prisma.sale.findFirst.mockResolvedValue({ id: 's1', organizationId: ORG });
      const service = await createService(prisma);
      await expect(service.findOne('s1', ORG)).resolves.toEqual({ id: 's1', organizationId: ORG });
    });
  });

  describe('create — validación de finca (anti cross-tenant)', () => {
    it('lanza NotFound si el farmId no pertenece a la organización', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);

      await expect(
        service.create(ORG, {
          farmId: 'farm-otra-org',
          saleType: SaleType.MILK,
          saleDate: '2026-01-01',
          quantity: 1,
          unit: 'L',
          unitPrice: 1,
          totalAmount: 1,
        } as any),
      ).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.farm.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: 'farm-otra-org', organizationId: ORG } }),
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('create — período de retiro', () => {
    it('bloquea la venta de animales en retiro (salvo BREEDING_ANIMAL)', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: 'farm1' });
      prisma.animal.findMany.mockResolvedValue([
        { id: 'a1', officialTag: 'CO123', privateTag: null, name: null, meatWithholdUntil: new Date() },
      ]);
      const service = await createService(prisma);

      await expect(
        service.create(ORG, {
          farmId: 'farm1',
          saleType: SaleType.LIVE_CATTLE,
          saleDate: '2026-01-01',
          quantity: 1,
          unit: 'cab',
          unitPrice: 100,
          totalAmount: 100,
          items: [{ animalId: 'a1', description: 'novillo', unitPrice: 100, totalAmount: 100 }],
        } as any),
      ).rejects.toThrow(/retiro activo.*CO123/);
      expect(prisma.$transaction).not.toHaveBeenCalled();
    });

    it('permite vender un reproductor aunque esté en retiro (BREEDING_ANIMAL)', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: 'farm1' });
      prisma.animal.findMany.mockResolvedValue([
        { id: 'a1', officialTag: 'CO123', meatWithholdUntil: new Date() },
      ]);
      const tx = {
        sale: { create: jest.fn().mockResolvedValue({ id: 'sale1', items: [] }) },
        animal: { updateMany: jest.fn() },
        animalEvent: { create: jest.fn() },
        financialMovement: { create: jest.fn() },
      };
      prisma.$transaction.mockImplementation((cb: any) => cb(tx));
      const service = await createService(prisma);

      await expect(
        service.create(ORG, {
          farmId: 'farm1',
          saleType: SaleType.BREEDING_ANIMAL,
          saleDate: '2026-01-01',
          quantity: 1,
          unit: 'cab',
          unitPrice: 100,
          totalAmount: 100,
          items: [{ animalId: 'a1', description: 'toro', unitPrice: 100, totalAmount: 100 }],
        } as any),
      ).resolves.toEqual({ id: 'sale1', items: [] });
      // BREEDING_ANIMAL no marca inactivos ni emite evento SALE
      expect(tx.animal.updateMany).not.toHaveBeenCalled();
      expect(tx.animalEvent.create).not.toHaveBeenCalled();
    });
  });

  describe('create — transacción (venta de carne en pie)', () => {
    function makeTx() {
      return {
        sale: { create: jest.fn().mockResolvedValue({ id: 'sale1', items: [] }) },
        animal: { updateMany: jest.fn().mockResolvedValue({ count: 2 }) },
        animalEvent: { create: jest.fn().mockResolvedValue({}) },
        financialMovement: { create: jest.fn().mockResolvedValue({}) },
      };
    }

    it('crea venta, marca animales inactivos, emite un animalEvent SALE por animal y un movimiento de ingreso', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: 'farm1' });
      prisma.animal.findMany.mockResolvedValue([]); // ninguno en retiro
      const tx = makeTx();
      prisma.$transaction.mockImplementation((cb: any) => cb(tx));
      const service = await createService(prisma);

      const out = await service.create(ORG, {
        farmId: 'farm1',
        saleType: SaleType.LIVE_CATTLE,
        saleDate: '2026-03-01',
        quantity: 2,
        unit: 'cab',
        unitPrice: 500,
        totalAmount: 1000,
        invoiceNumber: 'F-1',
        items: [
          { animalId: 'a1', description: 'n1', unitPrice: 500, totalAmount: 500 },
          { animalId: 'a2', description: 'n2', unitPrice: 500, totalAmount: 500 },
        ],
      } as any);

      expect(out).toEqual({ id: 'sale1', items: [] });
      expect(tx.sale.create).toHaveBeenCalledTimes(1);
      // Marca los dos animales como inactivos dentro de la org
      expect(tx.animal.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: { in: ['a1', 'a2'] }, organizationId: ORG },
          data: { isActive: false },
        }),
      );
      // Un evento SALE fila-por-fila por animal (no createMany)
      expect(tx.animalEvent.create).toHaveBeenCalledTimes(2);
      expect(tx.animalEvent.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ animalId: 'a1', eventType: 'SALE' }) }),
      );
      // Movimiento financiero de ingreso con categoría mapeada
      // `amount` pasó a ser Prisma.Decimal desde que el total se calcula en el
      // servidor, así que se compara el valor, no la instancia.
      const movement = tx.financialMovement.create.mock.calls[0][0].data;
      expect(movement.type).toBe('INCOME');
      expect(movement.category).toBe('Venta carne en pie');
      expect(Number(movement.amount)).toBe(1000);
      expect(tx.financialMovement.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            type: 'INCOME',
            category: 'Venta carne en pie',
          }),
        }),
      );
    });

    it('venta de leche sin items: no toca animales ni emite eventos', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue({ id: 'farm1' });
      const tx = makeTx();
      prisma.$transaction.mockImplementation((cb: any) => cb(tx));
      const service = await createService(prisma);

      await service.create(ORG, {
        farmId: 'farm1',
        saleType: SaleType.MILK,
        saleDate: '2026-03-01',
        quantity: 100,
        unit: 'L',
        unitPrice: 2,
        totalAmount: 200,
      } as any);

      expect(prisma.animal.findMany).not.toHaveBeenCalled();
      expect(tx.animal.updateMany).not.toHaveBeenCalled();
      expect(tx.animalEvent.create).not.toHaveBeenCalled();
      expect(tx.financialMovement.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ category: 'Venta de leche' }) }),
      );
    });
  });

  describe('profitability', () => {
    it('calcula el resumen YTD desde groupBy/aggregate', async () => {
      const prisma = buildPrisma();
      prisma.sale.groupBy.mockResolvedValue([
        { saleType: 'MILK', _sum: { totalAmount: 1000 }, _count: { _all: 3 } },
        { saleType: 'LIVE_CATTLE', _sum: { totalAmount: 4000 }, _count: { _all: 2 } },
      ]);
      prisma.financialMovement.aggregate.mockResolvedValue({ _sum: { amount: 2000 } });
      prisma.saleItem.count.mockResolvedValue(7);
      const service = await createService(prisma);

      const out = await service.profitability(ORG);

      expect(out.ytdRevenue).toBe(5000);
      expect(out.ytdExpense).toBe(2000);
      expect(out.ytdProfit).toBe(3000);
      expect(out.profitMarginPercent).toBe(60); // (3000/5000)*100
      expect(out.salesCount).toBe(5);
      expect(out.animalsSold).toBe(7);
      expect(out.revenueByType).toEqual({ MILK: 1000, LIVE_CATTLE: 4000 });
    });

    it('margen es null cuando no hay ingresos', async () => {
      const prisma = buildPrisma();
      prisma.sale.groupBy.mockResolvedValue([]);
      prisma.financialMovement.aggregate.mockResolvedValue({ _sum: { amount: null } });
      prisma.saleItem.count.mockResolvedValue(0);
      const service = await createService(prisma);

      const out = await service.profitability(ORG);
      expect(out.ytdRevenue).toBe(0);
      expect(out.profitMarginPercent).toBeNull();
    });

    it('propaga el filtro por finca a las tres consultas', async () => {
      const prisma = buildPrisma();
      prisma.sale.groupBy.mockResolvedValue([]);
      prisma.financialMovement.aggregate.mockResolvedValue({ _sum: { amount: 0 } });
      prisma.saleItem.count.mockResolvedValue(0);
      const service = await createService(prisma);

      await service.profitability(ORG, 'farm9');
      expect(prisma.sale.groupBy).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ farmId: 'farm9' }) }),
      );
      expect(prisma.financialMovement.aggregate).toHaveBeenCalledWith(
        expect.objectContaining({ where: expect.objectContaining({ farmId: 'farm9' }) }),
      );
    });
  });

  describe('remove', () => {
    it('exige que la venta exista en la org antes de borrar', async () => {
      const prisma = buildPrisma();
      prisma.sale.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);
      await expect(service.remove('s1', ORG)).rejects.toBeInstanceOf(NotFoundException);
      expect(prisma.sale.delete).not.toHaveBeenCalled();
    });

    it('borra la venta cuando existe', async () => {
      const prisma = buildPrisma();
      prisma.sale.findFirst.mockResolvedValue({ id: 's1', organizationId: ORG });
      prisma.sale.delete.mockResolvedValue({ id: 's1' });
      const service = await createService(prisma);
      await service.remove('s1', ORG);
      expect(prisma.sale.delete).toHaveBeenCalledWith({ where: { id: 's1' } });
    });
  });
});
