import { PaymentDirection } from '@prisma/client';
import { UserRole } from '@agrotech/shared';
import { ResolvedIdentity } from '../../dto/agent-intent';
import { PreparedRun, ToolContext, ToolDef, ToolGroup } from '../tool.types';
import { ReceivablesToolGroup } from './receivables.tools';
import { PurchasesToolGroup } from './purchases.tools';
import { ReportsToolGroup } from './reports.tools';

/**
 * Tests de comportamiento del bloque financiero-comercial del chatbot: cartera,
 * compras y reportes. Los servicios del ERP se simulan; lo que se verifica es la
 * capa que traduce lenguaje natural a llamadas al dominio — que es donde vive el
 * riesgo real (lado de la cartera invertido, ítems mal parseados, escrituras que
 * se ejecutan sin pasar por confirmación).
 */
/**
 * Doble del ExportService. Solo `enviar_reporte_pdf` lo usa; las herramientas de
 * lectura que prueba este archivo no lo tocan, así que basta con satisfacer el
 * constructor sin fingir un PDF.
 */
function exporterDouble() {
  return { toPdf: jest.fn(), toExcel: jest.fn() } as never;
}

describe('Herramientas financieras del chatbot', () => {
  const identity: ResolvedIdentity = {
    organizationId: 'org-1',
    actorId: 'actor-1',
    actorType: 'USER',
    displayName: 'Tester',
    phone: '+573000000000',
    farmId: null,
    role: UserRole.OWNER,
  };

  /** Contexto de prueba: captura lo preparado y resuelve nombres a ids fijos. */
  function makeCtx(overrides: Partial<ToolContext> = {}) {
    const prepared: { summary?: string; run?: PreparedRun } = {};
    const ctx: ToolContext = {
      identity,
      convKey: 'conv-1',
      prepare: (summary, _roles, run) => {
        prepared.summary = summary;
        prepared.run = run;
        return `PREPARADO (sin ejecutar). ${summary}`;
      },
      // Por defecto el canal no entrega adjuntos, que es el caso conservador:
      // una prueba que quiera el camino feliz lo sobrescribe.
      sendDocument: async () => false,
      resolveAnimal: async () => ({ id: 'a-1', farmId: 'f-1', label: '001' }),
      resolveFarmId: async () => ({ farmId: 'f-1' }),
      resolveCounterparty: async (name) => ({ id: 'cp-1', label: name }),
      resolveSupply: async (name) => ({ id: 'sup-1', label: name, unit: 'kg' }),
      ...overrides,
    };
    return { ctx, prepared };
  }

  const tool = (group: ToolGroup, name: string): ToolDef => {
    const t = group.tools().find((x) => x.name === name);
    if (!t) throw new Error(`herramienta ${name} no registrada`);
    return t;
  };

  // ─── Cartera ───────────────────────────────────────────────────────────────

  describe('registrar_abono', () => {
    function build(statement: Record<string, unknown> = { receivable: 500_000, payable: 200_000 }) {
      const createPayment = jest.fn().mockResolvedValue({
        id: 'pay-1',
        unallocated: 0,
        allocations: [{ id: 'al-1' }, { id: 'al-2' }],
      });
      const service = { createPayment, statement: jest.fn().mockResolvedValue(statement) };
      return { service, group: new ReceivablesToolGroup(service as any) };
    }

    it('prepara sin ejecutar y sólo escribe al confirmar', async () => {
      const { service, group } = build();
      const { ctx, prepared } = makeCtx();

      const out = await tool(group, 'registrar_abono').handler(
        { tercero: 'Lácteos del Valle', lado: 'CLIENTES', monto: 300000 },
        ctx,
      );

      expect(out).toContain('PREPARADO');
      expect(service.createPayment).not.toHaveBeenCalled();

      const done = await prepared.run!(identity);
      expect(service.createPayment).toHaveBeenCalledTimes(1);
      expect(service.createPayment.mock.calls[0][1]).toMatchObject({
        counterpartyId: 'cp-1',
        direction: PaymentDirection.INBOUND,
        amount: 300000,
      });
      expect(done).toContain('2 documento(s)');
    });

    it('traduce "proveedores" a un pago OUTBOUND', async () => {
      const { service, group } = build();
      const { ctx, prepared } = makeCtx();

      await tool(group, 'registrar_abono').handler(
        { tercero: 'Agroinsumos SAS', lado: 'PROVEEDORES', monto: 150000 },
        ctx,
      );
      await prepared.run!(identity);

      expect(service.createPayment.mock.calls[0][1].direction).toBe(PaymentDirection.OUTBOUND);
    });

    it('avisa en el resumen cuando el abono excede el saldo', async () => {
      const { group } = build({ receivable: 100_000, payable: 0 });
      const { ctx } = makeCtx();

      const out = await tool(group, 'registrar_abono').handler(
        { tercero: 'Lácteos del Valle', lado: 'CLIENTES', monto: 250000 },
        ctx,
      );
      expect(out).toContain('queda a favor');
    });

    it('rechaza montos no positivos antes de tocar el servicio', async () => {
      const { service, group } = build();
      const { ctx } = makeCtx();

      const out = await tool(group, 'registrar_abono').handler(
        { tercero: 'Lácteos del Valle', lado: 'CLIENTES', monto: 0 },
        ctx,
      );
      expect(out).toContain('mayor que 0');
      expect(service.statement).not.toHaveBeenCalled();
    });

    it('propaga el error legible cuando el tercero es ambiguo', async () => {
      const { service, group } = build();
      const { ctx } = makeCtx({
        resolveCounterparty: async () => ({ error: 'Hay varios terceros que coinciden' }),
      });

      const out = await tool(group, 'registrar_abono').handler(
        { tercero: 'Lácteos', lado: 'CLIENTES', monto: 10000 },
        ctx,
      );
      expect(out).toContain('varios terceros');
      expect(service.createPayment).not.toHaveBeenCalled();
    });
  });

  describe('cartera_por_edades', () => {
    it('resume los tramos del lado pedido', async () => {
      const aging = jest.fn().mockResolvedValue({
        asOf: '2026-08-27',
        totals: {
          total: 1_000_000, current: 600_000, d1_30: 200_000, d31_60: 100_000,
          d61_90: 50_000, d90Plus: 50_000, overdue: 400_000, overduePercent: 40,
          counterpartyCount: 3,
        },
        buckets: [{ legalName: 'Lácteos del Valle', total: 700_000, docCount: 2, daysOverdue: 15 }],
      });
      const group = new ReceivablesToolGroup({ aging } as any);
      const { ctx } = makeCtx();

      const out = await tool(group, 'cartera_por_edades').handler({ lado: 'PROVEEDORES' }, ctx);

      expect(aging.mock.calls[0][1].direction).toBe(PaymentDirection.OUTBOUND);
      expect(out).toContain('por pagar (proveedores)');
      expect(out).toContain('15d vencido');
    });
  });

  // ─── Compras ───────────────────────────────────────────────────────────────

  describe('registrar_compra', () => {
    function build() {
      const create = jest.fn().mockResolvedValue({
        id: 'pur-1', invoiceNumber: 'FV-900',
        subtotal: 1_000_000, taxAmount: 190_000, totalAmount: 1_190_000, dueDate: '2026-09-26',
      });
      const service = { create, list: jest.fn(), confirm: jest.fn(), cancel: jest.fn() };
      return { service, group: new PurchasesToolGroup(service as any) };
    }

    it('liga por nombre los renglones que son insumos y crea el borrador', async () => {
      const { service, group } = build();
      const { ctx } = makeCtx();

      const out = await tool(group, 'registrar_compra').handler(
        {
          proveedor: 'Agroinsumos SAS',
          numero_factura: 'FV-900',
          iva: 19,
          items: [
            { descripcion: 'Sal mineralizada', cantidad: 10, precio_unitario: 100000, insumo: 'Sal mineralizada' },
            { descripcion: 'Flete', cantidad: 1, precio_unitario: 0 },
          ],
        },
        ctx,
      );

      const dto = service.create.mock.calls[0][1];
      expect(dto.taxRate).toBe(19);
      expect(dto.items[0]).toMatchObject({ supplyId: 'sup-1', quantity: 10, unit: 'kg' });
      // El renglón sin insumo no debe inventarse una entrada de inventario.
      expect(dto.items[1].supplyId).toBeUndefined();
      expect(out).toContain('BORRADOR');
      expect(out).toContain('NO afecta inventario');
    });

    it('rechaza un renglón sin cantidad válida', async () => {
      const { service, group } = build();
      const { ctx } = makeCtx();

      const out = await tool(group, 'registrar_compra').handler(
        { proveedor: 'Agroinsumos SAS', items: [{ descripcion: 'Sal', cantidad: 0, precio_unitario: 5000 }] },
        ctx,
      );
      expect(out).toContain('mayor que 0');
      expect(service.create).not.toHaveBeenCalled();
    });

    it('exige al menos un renglón', async () => {
      const { service, group } = build();
      const { ctx } = makeCtx();

      const out = await tool(group, 'registrar_compra').handler(
        { proveedor: 'Agroinsumos SAS', items: [] },
        ctx,
      );
      expect(out).toContain('al menos un renglón');
      expect(service.create).not.toHaveBeenCalled();
    });
  });

  describe('confirmar_compra', () => {
    const draft = {
      id: 'pur-1', invoiceNumber: 'FV-900', status: 'DRAFT',
      totalAmount: 1_190_000, taxAmount: 190_000,
      counterparty: { legalName: 'Agroinsumos SAS' }, items: [{ id: 'i-1' }],
    };

    it('encuentra el borrador por número de factura y exige confirmación', async () => {
      const confirm = jest.fn().mockResolvedValue({ ...draft, status: 'CONFIRMED' });
      const service = { list: jest.fn().mockResolvedValue({ data: [draft] }), confirm };
      const group = new PurchasesToolGroup(service as any);
      const { ctx, prepared } = makeCtx();

      const out = await tool(group, 'confirmar_compra').handler({ factura: 'FV-900' }, ctx);
      expect(out).toContain('PREPARADO');
      expect(confirm).not.toHaveBeenCalled();

      const done = await prepared.run!(identity);
      expect(confirm).toHaveBeenCalledWith('pur-1', 'org-1');
      expect(done).toContain('confirmada');
    });

    it('avisa cuando no hay borrador con esa factura', async () => {
      const service = { list: jest.fn().mockResolvedValue({ data: [] }), confirm: jest.fn() };
      const group = new PurchasesToolGroup(service as any);
      const { ctx } = makeCtx();

      const out = await tool(group, 'confirmar_compra').handler({ factura: 'FV-404' }, ctx);
      expect(out).toContain('No encontré una compra en borrador');
    });

    it('no adivina cuando la referencia coincide con varias compras', async () => {
      const service = {
        list: jest.fn().mockResolvedValue({
          data: [
            { ...draft, id: 'pur-1', invoiceNumber: 'FV-900' },
            { ...draft, id: 'pur-2', invoiceNumber: 'FV-900' },
          ],
        }),
        confirm: jest.fn(),
      };
      const group = new PurchasesToolGroup(service as any);
      const { ctx } = makeCtx();

      const out = await tool(group, 'confirmar_compra').handler({ factura: 'FV-900' }, ctx);
      expect(out).toContain('varias compras');
      expect(service.confirm).not.toHaveBeenCalled();
    });
  });

  // ─── Reportes ──────────────────────────────────────────────────────────────

  describe('resumen_iva', () => {
    it('reporta el saldo con su etiqueta y el desglose por tarifa', async () => {
      const taxSummary = jest.fn().mockResolvedValue({
        period: { from: '2026-01-01', to: '2026-08-27' },
        generated: { lines: [{ taxRate: 19, base: 1_000_000, tax: 190_000 }], base: 1_000_000, tax: 190_000 },
        deductible: { lines: [{ taxRate: 19, base: 400_000, tax: 76_000 }], base: 400_000, tax: 76_000 },
        balance: 114_000,
        balanceLabel: 'A pagar',
      });
      const group = new ReportsToolGroup({ taxSummary } as any, exporterDouble());
      const { ctx } = makeCtx();

      const out = await tool(group, 'resumen_iva').handler({}, ctx);
      expect(out).toContain('A pagar: $114.000');
      expect(out).toContain('19%: base $1.000.000');
    });
  });

  describe('kardex_insumo', () => {
    it('resuelve el insumo por nombre y muestra saldos del periodo', async () => {
      const kardex = jest.fn().mockResolvedValue({
        supply: { name: 'Sal mineralizada', unit: 'kg', currentStock: 120, minStock: 50 },
        period: { from: '2026-01-01', to: '2026-08-27' },
        openingBalance: 100, closingBalance: 120, totalIn: 60, totalOut: 40,
        rows: [{ txDate: '2026-08-01', type: 'IN', quantityIn: 60, quantityOut: 0, balance: 160, reason: 'Compra' }],
      });
      const group = new ReportsToolGroup({ kardex } as any, exporterDouble());
      const { ctx } = makeCtx();

      const out = await tool(group, 'kardex_insumo').handler({ insumo: 'Sal mineralizada' }, ctx);
      expect(kardex.mock.calls[0][1].supplyId).toBe('sup-1');
      expect(out).toContain('Saldo inicial: 100 kg');
      expect(out).toContain('Saldo final: 120 kg');
    });

    it('no consulta el kardex si el insumo no existe', async () => {
      const kardex = jest.fn();
      const group = new ReportsToolGroup({ kardex } as any, exporterDouble());
      const { ctx } = makeCtx({
        resolveSupply: async () => ({ error: 'No encontré ningún insumo que se llame "melaza".' }),
      });

      const out = await tool(group, 'kardex_insumo').handler({ insumo: 'melaza' }, ctx);
      expect(out).toContain('No encontré');
      expect(kardex).not.toHaveBeenCalled();
    });
  });
});
