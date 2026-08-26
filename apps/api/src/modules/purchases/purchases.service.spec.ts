// Tests unitarios de PurchasesService con PrismaService mockeado. El foco está
// en el ciclo de vida (DRAFT → CONFIRMED → CANCELLED) y en que confirmar aplique
// las TRES cosas —inventario, egreso y CxP— o ninguna.
import { Test } from '@nestjs/testing';
import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Prisma, PaymentStatus, PurchaseStatus } from '@prisma/client';
import { PurchasesService } from './purchases.service';
import { PrismaService } from '../../prisma/prisma.service';

type AnyFn = jest.Mock;

function buildPrisma() {
  const tx = {
    $queryRaw: jest.fn() as AnyFn,
    purchase: {
      findUniqueOrThrow: jest.fn() as AnyFn,
      update: jest.fn() as AnyFn,
    },
    purchaseItem: { deleteMany: jest.fn() as AnyFn, createMany: jest.fn() as AnyFn },
    supply: { update: jest.fn() as AnyFn, updateMany: jest.fn() as AnyFn },
    supplyTransaction: { create: jest.fn() as AnyFn },
    financialMovement: { create: jest.fn() as AnyFn },
  };
  return {
    tx,
    farm: { findFirst: jest.fn() as AnyFn },
    counterparty: { findFirst: jest.fn() as AnyFn },
    supply: { count: jest.fn() as AnyFn },
    purchase: {
      findFirst: jest.fn() as AnyFn,
      findMany: jest.fn() as AnyFn,
      create: jest.fn() as AnyFn,
      delete: jest.fn() as AnyFn,
      count: jest.fn() as AnyFn,
      aggregate: jest.fn() as AnyFn,
    },
    purchaseItem: { deleteMany: jest.fn() as AnyFn },
    $transaction: jest.fn((cb: (t: unknown) => unknown) =>
      typeof cb === 'function' ? cb(tx) : Promise.resolve([]),
    ) as AnyFn,
  };
}

async function createService(prisma: ReturnType<typeof buildPrisma>) {
  const moduleRef = await Test.createTestingModule({
    providers: [PurchasesService, { provide: PrismaService, useValue: prisma }],
  }).compile();
  return moduleRef.get(PurchasesService);
}

const ORG = 'org1';
const ID = 'pu1';

const baseDto = (over: Record<string, unknown> = {}) =>
  ({
    purchaseDate: '2026-08-01',
    items: [{ description: 'Concentrado', quantity: 10, unitPrice: 100 }],
    ...over,
  }) as never;

/** Compra confirmable con un ítem ligado a inventario. */
const confirmable = (over: Record<string, unknown> = {}) => ({
  id: ID,
  farmId: 'f1',
  invoiceNumber: 'FC-1',
  purchaseDate: new Date('2026-08-01'),
  dueDate: new Date('2026-08-31'),
  totalAmount: new Prisma.Decimal(1000),
  paidAmount: new Prisma.Decimal(0),
  counterparty: { legalName: 'Proveedor' },
  items: [
    {
      supplyId: 's1',
      description: 'Concentrado',
      quantity: new Prisma.Decimal(10),
      unitPrice: new Prisma.Decimal(100),
    },
  ],
  ...over,
});

describe('PurchasesService', () => {
  beforeEach(() => jest.clearAllMocks());

  describe('create — totales y scoping', () => {
    it('recalcula el total desde los ítems e ignora cualquier total del cliente', async () => {
      const prisma = buildPrisma();
      prisma.purchase.create.mockResolvedValue({ id: ID });
      const service = await createService(prisma);

      await service.create(
        ORG,
        baseDto({
          items: [
            { description: 'A', quantity: 10, unitPrice: 100 }, // 1000
            { description: 'B', quantity: 3, unitPrice: 50 }, //    150
          ],
          taxRate: 19,
        }),
      );

      const data = prisma.purchase.create.mock.calls[0][0].data;
      expect(Number(data.subtotal)).toBe(1150);
      // El impuesto se DERIVA de la tarifa: 1150 × 19% = 218.50.
      expect(Number(data.taxAmount)).toBe(218.5);
      expect(Number(data.totalAmount)).toBe(1368.5);
      expect(Number(data.taxRate)).toBe(19);
      expect(data.status).toBe(PurchaseStatus.DRAFT);
    });

    it('nace sin vencimiento cuando es de contado', async () => {
      const prisma = buildPrisma();
      prisma.purchase.create.mockResolvedValue({ id: ID });
      const service = await createService(prisma);

      await service.create(ORG, baseDto({ paymentTermDays: 0 }));
      expect(prisma.purchase.create.mock.calls[0][0].data.dueDate).toBeNull();
    });

    it('hereda el plazo del proveedor y calcula el vencimiento', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: 'cp1', paymentTermDays: 30 });
      prisma.purchase.create.mockResolvedValue({ id: ID });
      const service = await createService(prisma);

      await service.create(ORG, baseDto({ counterpartyId: 'cp1' }));
      const due = prisma.purchase.create.mock.calls[0][0].data.dueDate as Date;
      expect(due.toISOString().slice(0, 10)).toBe('2026-08-31');
    });

    it('rechaza una finca de otra organización', async () => {
      const prisma = buildPrisma();
      prisma.farm.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);
      await expect(service.create(ORG, baseDto({ farmId: 'ajena' }))).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('rechaza un proveedor de otra organización', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);
      await expect(service.create(ORG, baseDto({ counterpartyId: 'ajeno' }))).rejects.toBeInstanceOf(
        NotFoundException,
      );
    });

    it('rechaza insumos que no son de la organización', async () => {
      const prisma = buildPrisma();
      prisma.supply.count.mockResolvedValue(0); // se pidió 1, no se halló ninguno
      const service = await createService(prisma);
      await expect(
        service.create(ORG, baseDto({ items: [{ supplyId: 'ajeno', description: 'X', quantity: 1, unitPrice: 1 }] })),
      ).rejects.toBeInstanceOf(BadRequestException);
    });
  });

  describe('confirm', () => {
    it('aplica inventario, egreso y cuenta por pagar', async () => {
      const prisma = buildPrisma();
      prisma.tx.$queryRaw.mockResolvedValue([{ id: ID, status: PurchaseStatus.DRAFT }]);
      prisma.tx.purchase.findUniqueOrThrow.mockResolvedValue(confirmable());
      prisma.tx.purchase.update.mockResolvedValue({ id: ID });
      const service = await createService(prisma);

      await service.confirm(ID, ORG);

      // 1. inventario
      expect(prisma.tx.supply.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 's1' },
          data: expect.objectContaining({ currentStock: { increment: new Prisma.Decimal(10) } }),
        }),
      );
      expect(prisma.tx.supplyTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ type: 'IN' }) }),
      );
      // 2. egreso
      expect(prisma.tx.financialMovement.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ type: 'EXPENSE' }) }),
      );
      // 3. cuenta por pagar viva
      const update = prisma.tx.purchase.update.mock.calls[0][0].data;
      expect(update.status).toBe(PurchaseStatus.CONFIRMED);
      expect(update.paymentStatus).toBe(PaymentStatus.PENDING);
      expect(Number(update.paidAmount)).toBe(0);
    });

    it('la compra de contado nace saldada, sin cuenta por pagar', async () => {
      const prisma = buildPrisma();
      prisma.tx.$queryRaw.mockResolvedValue([{ id: ID, status: PurchaseStatus.DRAFT }]);
      prisma.tx.purchase.findUniqueOrThrow.mockResolvedValue(confirmable({ dueDate: null }));
      prisma.tx.purchase.update.mockResolvedValue({ id: ID });
      const service = await createService(prisma);

      await service.confirm(ID, ORG);
      const update = prisma.tx.purchase.update.mock.calls[0][0].data;
      expect(update.paymentStatus).toBe(PaymentStatus.PAID);
      expect(Number(update.paidAmount)).toBe(1000);
    });

    it('no duplica stock ni gasto al confirmar dos veces', async () => {
      const prisma = buildPrisma();
      prisma.tx.$queryRaw.mockResolvedValue([{ id: ID, status: PurchaseStatus.CONFIRMED }]);
      const service = await createService(prisma);

      await expect(service.confirm(ID, ORG)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.tx.supply.update).not.toHaveBeenCalled();
      expect(prisma.tx.financialMovement.create).not.toHaveBeenCalled();
    });

    it('ignora los ítems sin insumo al mover inventario', async () => {
      const prisma = buildPrisma();
      prisma.tx.$queryRaw.mockResolvedValue([{ id: ID, status: PurchaseStatus.DRAFT }]);
      prisma.tx.purchase.findUniqueOrThrow.mockResolvedValue(
        confirmable({
          items: [
            { supplyId: null, description: 'Flete', quantity: new Prisma.Decimal(1), unitPrice: new Prisma.Decimal(500) },
          ],
        }),
      );
      prisma.tx.purchase.update.mockResolvedValue({ id: ID });
      const service = await createService(prisma);

      await service.confirm(ID, ORG);
      expect(prisma.tx.supply.update).not.toHaveBeenCalled();
      // pero el gasto sí se registra: un flete es gasto aunque no sea inventario
      expect(prisma.tx.financialMovement.create).toHaveBeenCalled();
    });

    it('lanza NotFound si la compra no es de la organización', async () => {
      const prisma = buildPrisma();
      prisma.tx.$queryRaw.mockResolvedValue([]);
      const service = await createService(prisma);
      await expect(service.confirm(ID, ORG)).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('cancel', () => {
    it('revierte inventario y egreso de una compra confirmada', async () => {
      const prisma = buildPrisma();
      prisma.tx.$queryRaw.mockResolvedValue([{ id: ID, status: PurchaseStatus.CONFIRMED }]);
      prisma.tx.purchase.findUniqueOrThrow.mockResolvedValue(confirmable());
      prisma.tx.supply.updateMany.mockResolvedValue({ count: 1 });
      prisma.tx.purchase.update.mockResolvedValue({ id: ID });
      const service = await createService(prisma);

      await service.cancel(ID, ORG);

      expect(prisma.tx.supply.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          data: { currentStock: { decrement: new Prisma.Decimal(10) } },
        }),
      );
      expect(prisma.tx.supplyTransaction.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ type: 'OUT' }) }),
      );
      // La contrapartida es un movimiento nuevo, no un borrado del original.
      expect(prisma.tx.financialMovement.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ type: 'INCOME' }) }),
      );
      expect(prisma.tx.purchase.update.mock.calls[0][0].data.status).toBe(
        PurchaseStatus.CANCELLED,
      );
    });

    it('se niega a anular si el insumo ya se consumió', async () => {
      const prisma = buildPrisma();
      prisma.tx.$queryRaw.mockResolvedValue([{ id: ID, status: PurchaseStatus.CONFIRMED }]);
      prisma.tx.purchase.findUniqueOrThrow.mockResolvedValue(confirmable());
      prisma.tx.supply.updateMany.mockResolvedValue({ count: 0 }); // stock insuficiente
      const service = await createService(prisma);

      await expect(service.cancel(ID, ORG)).rejects.toBeInstanceOf(ConflictException);
    });

    it('se niega a anular una compra con abonos aplicados', async () => {
      const prisma = buildPrisma();
      prisma.tx.$queryRaw.mockResolvedValue([{ id: ID, status: PurchaseStatus.CONFIRMED }]);
      prisma.tx.purchase.findUniqueOrThrow.mockResolvedValue(
        confirmable({ paidAmount: new Prisma.Decimal(500) }),
      );
      const service = await createService(prisma);

      await expect(service.cancel(ID, ORG)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.tx.supply.updateMany).not.toHaveBeenCalled();
    });

    it('anular un borrador no toca inventario ni finanzas', async () => {
      const prisma = buildPrisma();
      prisma.tx.$queryRaw.mockResolvedValue([{ id: ID, status: PurchaseStatus.DRAFT }]);
      prisma.tx.purchase.findUniqueOrThrow.mockResolvedValue(confirmable());
      prisma.tx.purchase.update.mockResolvedValue({ id: ID });
      const service = await createService(prisma);

      await service.cancel(ID, ORG);
      expect(prisma.tx.supply.updateMany).not.toHaveBeenCalled();
      expect(prisma.tx.financialMovement.create).not.toHaveBeenCalled();
    });

    it('rechaza anular dos veces', async () => {
      const prisma = buildPrisma();
      prisma.tx.$queryRaw.mockResolvedValue([{ id: ID, status: PurchaseStatus.CANCELLED }]);
      const service = await createService(prisma);
      await expect(service.cancel(ID, ORG)).rejects.toBeInstanceOf(ConflictException);
    });
  });

  describe('update / remove — solo borradores', () => {
    it('rechaza editar una compra confirmada', async () => {
      const prisma = buildPrisma();
      prisma.purchase.findFirst.mockResolvedValue({ id: ID, status: PurchaseStatus.CONFIRMED });
      const service = await createService(prisma);
      await expect(service.update(ID, ORG, {} as never)).rejects.toBeInstanceOf(ConflictException);
    });

    it('rechaza borrar una compra confirmada', async () => {
      const prisma = buildPrisma();
      prisma.purchase.findFirst.mockResolvedValue({ id: ID, status: PurchaseStatus.CONFIRMED });
      const service = await createService(prisma);
      await expect(service.remove(ID, ORG)).rejects.toBeInstanceOf(ConflictException);
      expect(prisma.purchase.delete).not.toHaveBeenCalled();
    });

    it('borra un borrador', async () => {
      const prisma = buildPrisma();
      prisma.purchase.findFirst.mockResolvedValue({ id: ID, status: PurchaseStatus.DRAFT });
      prisma.purchase.delete.mockResolvedValue({ id: ID });
      const service = await createService(prisma);
      await service.remove(ID, ORG);
      expect(prisma.purchase.delete).toHaveBeenCalledWith({ where: { id: ID } });
    });
  });

  describe('summary', () => {
    it('calcula el saldo por pagar como total menos abonado', async () => {
      const prisma = buildPrisma();
      prisma.purchase.aggregate
        .mockResolvedValueOnce({ _sum: { totalAmount: new Prisma.Decimal(5000) }, _count: { _all: 3 } })
        .mockResolvedValueOnce({
          _sum: { totalAmount: new Prisma.Decimal(2000), paidAmount: new Prisma.Decimal(750) },
        });
      prisma.purchase.count.mockResolvedValue(2);
      const service = await createService(prisma);

      const r = await service.summary(ORG);
      expect(r.ytdTotal).toBe(5000);
      expect(r.ytdCount).toBe(3);
      expect(r.payableBalance).toBe(1250);
      expect(r.draftCount).toBe(2);
    });
  });
});
