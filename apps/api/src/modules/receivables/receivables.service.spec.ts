// Tests unitarios de ReceivablesService con PrismaService mockeado. El foco está
// en la aritmética del dinero (reparto FIFO, saldos, transición de estados) y en
// los rechazos: es el único módulo donde un error de redondeo o un cruce mal
// validado se traduce en plata mal contada.
import { Test } from '@nestjs/testing';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma, PaymentDirection, PaymentStatus } from '@prisma/client';
import { ReceivablesService } from './receivables.service';
import { PrismaService } from '../../prisma/prisma.service';

type AnyFn = jest.Mock;

function buildPrisma() {
  const tx = {
    payment: { create: jest.fn() as AnyFn },
    sale: { update: jest.fn() as AnyFn },
    purchase: { update: jest.fn() as AnyFn },
    $queryRaw: jest.fn() as AnyFn,
  };
  return {
    tx,
    counterparty: { findFirst: jest.fn() as AnyFn },
    farm: { findFirst: jest.fn() as AnyFn },
    sale: { findMany: jest.fn() as AnyFn },
    purchase: { findMany: jest.fn() as AnyFn },
    payment: { findMany: jest.fn() as AnyFn, count: jest.fn() as AnyFn },
    $queryRaw: jest.fn() as AnyFn,
    $transaction: jest.fn((cb: (t: unknown) => unknown) =>
      typeof cb === 'function' ? cb(tx) : Promise.resolve([]),
    ) as AnyFn,
  };
}

async function createService(prisma: ReturnType<typeof buildPrisma>) {
  const moduleRef = await Test.createTestingModule({
    providers: [ReceivablesService, { provide: PrismaService, useValue: prisma }],
  }).compile();
  return moduleRef.get(ReceivablesService);
}

const ORG = 'org1';
const CP = 'cp1';

/** Fila tal como la devuelve el SELECT ... FOR UPDATE de lockDocuments. */
const doc = (id: string, total: number, paid = 0, daysAgo = 0) => ({
  id,
  total_amount: new Prisma.Decimal(total),
  paid_amount: new Prisma.Decimal(paid),
  doc_date: new Date(Date.now() - daysAgo * 86_400_000),
});

function basePayment(over: Record<string, unknown> = {}) {
  return {
    counterpartyId: CP,
    direction: PaymentDirection.INBOUND,
    amount: 100,
    paidAt: '2026-08-26',
    ...over,
  } as never;
}

describe('ReceivablesService', () => {
  describe('createPayment — scoping', () => {
    it('rechaza un tercero que no pertenece a la organización', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);

      await expect(service.createPayment(ORG, basePayment())).rejects.toBeInstanceOf(
        NotFoundException,
      );
      expect(prisma.counterparty.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({ where: { id: CP, organizationId: ORG } }),
      );
    });

    it('rechaza una finca de otra organización', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: CP, legalName: 'X' });
      prisma.farm.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);

      await expect(
        service.createPayment(ORG, basePayment({ farmId: 'otra-finca' })),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });

  describe('createPayment — reparto FIFO', () => {
    beforeEach(() => jest.clearAllMocks());

    it('salda los documentos más antiguos y deja el último en PARTIAL', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: CP, legalName: 'Cliente' });
      // Devueltos ya ordenados por fecha ascendente, como hace el ORDER BY.
      prisma.tx.$queryRaw.mockResolvedValue([
        doc('viejo', 100, 0, 90),
        doc('medio', 50, 0, 60),
        doc('nuevo', 200, 0, 10),
      ]);
      prisma.tx.payment.create.mockResolvedValue({ id: 'p1', allocations: [] });
      const service = await createService(prisma);

      await service.createPayment(ORG, basePayment({ amount: 175 }));

      const created = prisma.tx.payment.create.mock.calls[0][0].data;
      const allocs = created.allocations.create;
      expect(allocs).toHaveLength(3);
      expect(allocs[0]).toMatchObject({ saleId: 'viejo' });
      expect(Number(allocs[0].amount)).toBe(100);
      expect(Number(allocs[1].amount)).toBe(50);
      expect(Number(allocs[2].amount)).toBe(25); // remanente al tercero
      expect(Number(created.unallocated)).toBe(0);

      // Estados: los dos primeros quedan saldados, el tercero parcial.
      const updates = prisma.tx.sale.update.mock.calls.map(
        (c: unknown[]) => c[0] as { data: { paymentStatus: PaymentStatus; paidAmount: Prisma.Decimal } },
      );
      expect(updates[0].data.paymentStatus).toBe(PaymentStatus.PAID);
      expect(updates[1].data.paymentStatus).toBe(PaymentStatus.PAID);
      expect(updates[2].data.paymentStatus).toBe(PaymentStatus.PARTIAL);
      expect(Number(updates[2].data.paidAmount)).toBe(25);
    });

    it('respeta el saldo ya abonado al calcular cuánto cabe en cada documento', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: CP, legalName: 'Cliente' });
      prisma.tx.$queryRaw.mockResolvedValue([doc('parcial', 100, 70, 30)]);
      prisma.tx.payment.create.mockResolvedValue({ id: 'p1', allocations: [] });
      const service = await createService(prisma);

      await service.createPayment(ORG, basePayment({ amount: 100 }));

      const created = prisma.tx.payment.create.mock.calls[0][0].data;
      // Solo caben 30 (100 - 70); los otros 70 quedan como abono a cuenta.
      expect(Number(created.allocations.create[0].amount)).toBe(30);
      expect(Number(created.unallocated)).toBe(70);
      const update = prisma.tx.sale.update.mock.calls[0][0];
      expect(Number(update.data.paidAmount)).toBe(100);
      expect(update.data.paymentStatus).toBe(PaymentStatus.PAID);
    });

    it('deja el abono íntegro sin cruzar cuando el tercero no tiene documentos abiertos', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: CP, legalName: 'Cliente' });
      prisma.tx.$queryRaw.mockResolvedValue([]);
      prisma.tx.payment.create.mockResolvedValue({ id: 'p1', allocations: [] });
      const service = await createService(prisma);

      await service.createPayment(ORG, basePayment({ amount: 500 }));

      const created = prisma.tx.payment.create.mock.calls[0][0].data;
      expect(created.allocations.create).toHaveLength(0);
      expect(Number(created.unallocated)).toBe(500);
      expect(prisma.tx.sale.update).not.toHaveBeenCalled();
    });

    it('no pierde centavos al repartir montos con decimales', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: CP, legalName: 'Cliente' });
      prisma.tx.$queryRaw.mockResolvedValue([
        doc('a', 33.33, 0, 30),
        doc('b', 33.33, 0, 20),
        doc('c', 33.34, 0, 10),
      ]);
      prisma.tx.payment.create.mockResolvedValue({ id: 'p1', allocations: [] });
      const service = await createService(prisma);

      await service.createPayment(ORG, basePayment({ amount: 100 }));

      const created = prisma.tx.payment.create.mock.calls[0][0].data;
      const sum = created.allocations.create.reduce(
        (a: Prisma.Decimal, x: { amount: Prisma.Decimal }) => a.plus(x.amount),
        new Prisma.Decimal(0),
      );
      expect(sum.toFixed(2)).toBe('100.00');
      expect(Number(created.unallocated)).toBe(0);
    });
  });

  describe('createPayment — cruces explícitos', () => {
    beforeEach(() => jest.clearAllMocks());

    it('rechaza cruzar un abono de cliente contra una compra', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: CP, legalName: 'Cliente' });
      const service = await createService(prisma);

      await expect(
        service.createPayment(
          ORG,
          basePayment({ allocations: [{ purchaseId: 'pu1', amount: 10 }] }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rechaza documentos repetidos en los cruces', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: CP, legalName: 'Cliente' });
      const service = await createService(prisma);

      await expect(
        service.createPayment(
          ORG,
          basePayment({
            allocations: [
              { saleId: 's1', amount: 10 },
              { saleId: 's1', amount: 10 },
            ],
          }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rechaza un documento que no es del tercero o ya está saldado', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: CP, legalName: 'Cliente' });
      prisma.tx.$queryRaw.mockResolvedValue([]); // el lock no lo encontró
      const service = await createService(prisma);

      await expect(
        service.createPayment(ORG, basePayment({ allocations: [{ saleId: 's1', amount: 10 }] })),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rechaza un cruce que excede el saldo del documento', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: CP, legalName: 'Cliente' });
      prisma.tx.$queryRaw.mockResolvedValue([doc('s1', 100, 80)]);
      const service = await createService(prisma);

      await expect(
        service.createPayment(
          ORG,
          basePayment({ amount: 50, allocations: [{ saleId: 's1', amount: 50 }] }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('rechaza cruces que suman más que el abono', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: CP, legalName: 'Cliente' });
      prisma.tx.$queryRaw.mockResolvedValue([doc('s1', 100), doc('s2', 100)]);
      const service = await createService(prisma);

      await expect(
        service.createPayment(
          ORG,
          basePayment({
            amount: 100,
            allocations: [
              { saleId: 's1', amount: 60 },
              { saleId: 's2', amount: 60 },
            ],
          }),
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('aplica el pago a COMPRAS cuando la dirección es OUTBOUND', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({ id: CP, legalName: 'Proveedor' });
      prisma.tx.$queryRaw.mockResolvedValue([doc('pu1', 100)]);
      prisma.tx.payment.create.mockResolvedValue({ id: 'p1', allocations: [] });
      const service = await createService(prisma);

      await service.createPayment(
        ORG,
        basePayment({
          direction: PaymentDirection.OUTBOUND,
          amount: 100,
          allocations: [{ purchaseId: 'pu1', amount: 100 }],
        }),
      );

      expect(prisma.tx.purchase.update).toHaveBeenCalled();
      expect(prisma.tx.sale.update).not.toHaveBeenCalled();
      const created = prisma.tx.payment.create.mock.calls[0][0].data;
      expect(created.allocations.create[0]).toMatchObject({ purchaseId: 'pu1' });
    });
  });

  describe('statement', () => {
    it('rechaza un tercero de otra organización', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue(null);
      const service = await createService(prisma);
      await expect(service.statement(ORG, CP)).rejects.toBeInstanceOf(NotFoundException);
    });

    it('calcula saldo neto y cupo disponible', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({
        id: CP,
        legalName: 'Cliente',
        taxId: '900',
        kind: 'CLIENT',
        paymentTermDays: 30,
        creditLimit: new Prisma.Decimal(1000),
      });
      prisma.sale.findMany.mockResolvedValue([
        { totalAmount: new Prisma.Decimal(500), paidAmount: new Prisma.Decimal(200) },
        { totalAmount: new Prisma.Decimal(300), paidAmount: new Prisma.Decimal(0) },
      ]);
      prisma.purchase.findMany.mockResolvedValue([
        { totalAmount: new Prisma.Decimal(100), paidAmount: new Prisma.Decimal(40) },
      ]);
      prisma.payment.findMany.mockResolvedValue([]);
      const service = await createService(prisma);

      const r = await service.statement(ORG, CP);
      expect(r.receivable).toBe(600); // (500-200) + (300-0)
      expect(r.payable).toBe(60); // 100-40
      expect(r.netBalance).toBe(540);
      expect(r.creditAvailable).toBe(400); // 1000 - 600
      expect(r.creditExceeded).toBe(false);
    });

    it('marca el cupo como excedido cuando el saldo lo supera', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({
        id: CP, legalName: 'C', taxId: null, kind: 'CLIENT',
        paymentTermDays: 30, creditLimit: new Prisma.Decimal(100),
      });
      prisma.sale.findMany.mockResolvedValue([
        { totalAmount: new Prisma.Decimal(500), paidAmount: new Prisma.Decimal(0) },
      ]);
      prisma.purchase.findMany.mockResolvedValue([]);
      prisma.payment.findMany.mockResolvedValue([]);
      const service = await createService(prisma);

      const r = await service.statement(ORG, CP);
      expect(r.creditExceeded).toBe(true);
      expect(r.creditAvailable).toBe(-400);
    });

    it('deja cupo disponible en null cuando el tercero no tiene cupo definido', async () => {
      const prisma = buildPrisma();
      prisma.counterparty.findFirst.mockResolvedValue({
        id: CP, legalName: 'C', taxId: null, kind: 'CLIENT',
        paymentTermDays: 0, creditLimit: null,
      });
      prisma.sale.findMany.mockResolvedValue([]);
      prisma.purchase.findMany.mockResolvedValue([]);
      prisma.payment.findMany.mockResolvedValue([]);
      const service = await createService(prisma);

      const r = await service.statement(ORG, CP);
      expect(r.creditAvailable).toBeNull();
      expect(r.creditExceeded).toBe(false);
    });
  });

  describe('aging', () => {
    it('suma los tramos y calcula el porcentaje vencido', async () => {
      const prisma = buildPrisma();
      prisma.$queryRaw.mockResolvedValue([
        {
          counterparty_id: 'c1', legal_name: 'Uno', doc_count: BigInt(2),
          total: new Prisma.Decimal(1000), current: new Prisma.Decimal(400),
          d1_30: new Prisma.Decimal(600), d31_60: new Prisma.Decimal(0),
          d61_90: new Prisma.Decimal(0), d90_plus: new Prisma.Decimal(0),
          oldest_due: new Date('2026-08-01'),
        },
        {
          counterparty_id: 'c2', legal_name: 'Dos', doc_count: BigInt(1),
          total: new Prisma.Decimal(1000), current: new Prisma.Decimal(1000),
          d1_30: new Prisma.Decimal(0), d31_60: new Prisma.Decimal(0),
          d61_90: new Prisma.Decimal(0), d90_plus: new Prisma.Decimal(0),
          oldest_due: null,
        },
      ]);
      const service = await createService(prisma);

      const r = await service.aging(ORG, { asOf: '2026-08-26' });
      expect(r.totals.total).toBe(2000);
      expect(r.totals.current).toBe(1400);
      expect(r.totals.overdue).toBe(600);
      expect(r.totals.overduePercent).toBe(30);
      expect(r.totals.counterpartyCount).toBe(2);
      // El tercero sin vencimiento no acumula mora.
      expect(r.buckets[1].daysOverdue).toBe(0);
      expect(r.buckets[0].daysOverdue).toBe(25);
    });

    it('no divide por cero cuando no hay cartera', async () => {
      const prisma = buildPrisma();
      prisma.$queryRaw.mockResolvedValue([]);
      const service = await createService(prisma);

      const r = await service.aging(ORG, {});
      expect(r.totals.total).toBe(0);
      expect(r.totals.overduePercent).toBe(0);
      expect(r.buckets).toEqual([]);
    });

    it('usa INBOUND por defecto', async () => {
      const prisma = buildPrisma();
      prisma.$queryRaw.mockResolvedValue([]);
      const service = await createService(prisma);
      const r = await service.aging(ORG, {});
      expect(r.direction).toBe(PaymentDirection.INBOUND);
    });
  });

  describe('summary', () => {
    it('calcula el capital de trabajo como por cobrar menos por pagar', async () => {
      const prisma = buildPrisma();
      prisma.$queryRaw
        .mockResolvedValueOnce([
          {
            counterparty_id: 'c1', legal_name: 'Cliente', doc_count: BigInt(1),
            total: new Prisma.Decimal(900), current: new Prisma.Decimal(900),
            d1_30: new Prisma.Decimal(0), d31_60: new Prisma.Decimal(0),
            d61_90: new Prisma.Decimal(0), d90_plus: new Prisma.Decimal(0),
            oldest_due: null,
          },
        ])
        .mockResolvedValueOnce([
          {
            counterparty_id: 'p1', legal_name: 'Proveedor', doc_count: BigInt(1),
            total: new Prisma.Decimal(400), current: new Prisma.Decimal(400),
            d1_30: new Prisma.Decimal(0), d31_60: new Prisma.Decimal(0),
            d61_90: new Prisma.Decimal(0), d90_plus: new Prisma.Decimal(0),
            oldest_due: null,
          },
        ]);
      const service = await createService(prisma);

      const r = await service.summary(ORG);
      expect(r.receivable.total).toBe(900);
      expect(r.payable.total).toBe(400);
      expect(r.workingCapital).toBe(500);
      expect(r.topDebtors).toHaveLength(1);
    });
  });
});
