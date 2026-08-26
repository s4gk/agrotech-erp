import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma, PaymentDirection } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ReceivablesService } from '../receivables/receivables.service';

const D = Prisma.Decimal;

/**
 * Ventana de fechas normalizada a días completos, TODO en UTC.
 *
 * Mezclar `new Date('2026-01-01')` (que parsea como medianoche UTC) con
 * `setHours` (que opera en la zona local) corría el rango un día entero en
 * cualquier servidor con offset positivo, y el reporte salía titulado con
 * fechas que nadie pidió. `txDate` es columna DATE, así que UTC es lo correcto.
 */
function resolveRange(from?: string, to?: string) {
  const parse = (s: string) => {
    const [y, m, d] = s.slice(0, 10).split('-').map(Number);
    return { y, m, d };
  };

  const now = new Date();
  const endParts = to
    ? parse(to)
    : { y: now.getUTCFullYear(), m: now.getUTCMonth() + 1, d: now.getUTCDate() };
  const end = new Date(Date.UTC(endParts.y, endParts.m - 1, endParts.d, 23, 59, 59, 999));

  const startParts = from ? parse(from) : { y: endParts.y, m: 1, d: 1 };
  const start = new Date(Date.UTC(startParts.y, startParts.m - 1, startParts.d, 0, 0, 0, 0));

  if (start > end) throw new BadRequestException('La fecha inicial es posterior a la final');
  return { start, end };
}

/**
 * Reportes financieros.
 *
 * ALCANCE, dicho sin adornos: el estado de resultados se construye agregando
 * `financial_movements` por categoría, NO sobre un plan de cuentas con partida
 * doble (que todavía no existe). Sirve para leer el negocio y para exportarlo,
 * pero no reemplaza la contabilidad formal ni un balance general — para eso
 * hacen falta asientos balanceados y cuentas de balance, no solo de resultados.
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly receivables: ReceivablesService,
  ) {}

  /**
   * Estado de resultados del periodo, con comparativo contra el periodo
   * inmediatamente anterior de la MISMA duración (no contra el mes calendario
   * anterior: comparar 45 días contra 30 daría una variación falsa).
   */
  async incomeStatement(
    organizationId: string,
    params: { from?: string; to?: string; farmId?: string } = {},
  ) {
    const { start, end } = resolveRange(params.from, params.to);
    const spanMs = end.getTime() - start.getTime();
    const prevEnd = new Date(start.getTime() - 1);
    const prevStart = new Date(prevEnd.getTime() - spanMs);

    const scope = (a: Date, b: Date): Prisma.FinancialMovementWhereInput => ({
      organizationId,
      ...(params.farmId ? { farmId: params.farmId } : {}),
      txDate: { gte: a, lte: b },
    });

    const [current, previous] = await Promise.all([
      this.prisma.financialMovement.groupBy({
        by: ['type', 'category'],
        where: scope(start, end),
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.financialMovement.groupBy({
        by: ['type', 'category'],
        where: scope(prevStart, prevEnd),
        _sum: { amount: true },
      }),
    ]);

    const prevByKey = new Map(
      previous.map((r) => [`${r.type}|${r.category}`, Number(r._sum.amount ?? 0)]),
    );

    const build = (type: 'INCOME' | 'EXPENSE') => {
      const lines = current
        .filter((r) => r.type === type)
        .map((r) => {
          const amount = Number(r._sum.amount ?? 0);
          const prior = prevByKey.get(`${type}|${r.category}`) ?? 0;
          return {
            category: r.category,
            amount,
            count: r._count._all,
            priorAmount: prior,
            variation: amount - prior,
            // Sin base previa la variación porcentual no existe (no es 100%,
            // es indefinida): se devuelve null y la UI muestra "nuevo".
            variationPercent: prior > 0 ? +(((amount - prior) / prior) * 100).toFixed(1) : null,
          };
        })
        .sort((a, b) => b.amount - a.amount);
      const total = lines.reduce((a, l) => a + l.amount, 0);
      const priorTotal = lines.reduce((a, l) => a + l.priorAmount, 0);
      return { lines, total, priorTotal };
    };

    const income = build('INCOME');
    const expense = build('EXPENSE');
    const profit = income.total - expense.total;
    const priorProfit = income.priorTotal - expense.priorTotal;

    // Peso de cada línea sobre su total, para leer la estructura de un vistazo.
    const withShare = (g: ReturnType<typeof build>) =>
      g.lines.map((l) => ({
        ...l,
        sharePercent: g.total > 0 ? +((l.amount / g.total) * 100).toFixed(1) : 0,
      }));

    return {
      period: { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) },
      comparedTo: {
        from: prevStart.toISOString().slice(0, 10),
        to: prevEnd.toISOString().slice(0, 10),
      },
      income: { ...income, lines: withShare(income) },
      expense: { ...expense, lines: withShare(expense) },
      profit,
      priorProfit,
      profitVariation: profit - priorProfit,
      marginPercent: income.total > 0 ? +((profit / income.total) * 100).toFixed(1) : null,
      priorMarginPercent:
        income.priorTotal > 0 ? +((priorProfit / income.priorTotal) * 100).toFixed(1) : null,
    };
  }

  /**
   * Kardex de un insumo: cada movimiento con su saldo corrido.
   *
   * El saldo inicial se calcula sumando TODO lo anterior a la ventana, no
   * asumiendo cero: un kardex que arranca en cero a mitad de año miente.
   *
   * Valorización: cada línea usa el precio de su propio movimiento. Todavía no
   * hay costeo promedio ponderado ni PEPS — eso exige el modelo de capas de
   * costo. Aquí el valor es informativo, no es costo de ventas.
   */
  async kardex(
    organizationId: string,
    params: { supplyId: string; from?: string; to?: string },
  ) {
    const supply = await this.prisma.supply.findFirst({
      where: { id: params.supplyId, organizationId },
      select: { id: true, name: true, unit: true, currentStock: true, minStock: true },
    });
    if (!supply) throw new NotFoundException('Insumo no encontrado');

    const { start, end } = resolveRange(params.from, params.to);

    const [priorIn, priorOut, movements] = await Promise.all([
      this.prisma.supplyTransaction.aggregate({
        where: { supplyId: supply.id, organizationId, type: 'IN', txDate: { lt: start } },
        _sum: { quantity: true },
      }),
      this.prisma.supplyTransaction.aggregate({
        where: { supplyId: supply.id, organizationId, type: 'OUT', txDate: { lt: start } },
        _sum: { quantity: true },
      }),
      this.prisma.supplyTransaction.findMany({
        where: { supplyId: supply.id, organizationId, txDate: { gte: start, lte: end } },
        orderBy: [{ txDate: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    const opening = new D(priorIn._sum.quantity ?? 0).minus(priorOut._sum.quantity ?? 0);

    let running = opening;
    let totalIn = new D(0);
    let totalOut = new D(0);
    const rows = movements.map((m) => {
      const qty = new D(m.quantity);
      const isIn = m.type === 'IN';
      running = isIn ? running.plus(qty) : running.minus(qty);
      if (isIn) totalIn = totalIn.plus(qty);
      else totalOut = totalOut.plus(qty);
      return {
        id: m.id,
        txDate: m.txDate,
        type: m.type,
        reason: m.reason,
        reference: m.reference,
        quantityIn: isIn ? Number(qty) : 0,
        quantityOut: isIn ? 0 : Number(qty),
        unitPrice: m.unitPrice ? Number(m.unitPrice) : null,
        value: m.unitPrice ? Number(qty.times(m.unitPrice)) : null,
        balance: Number(running),
      };
    });

    return {
      supply: {
        id: supply.id,
        name: supply.name,
        unit: supply.unit,
        currentStock: Number(supply.currentStock),
        minStock: Number(supply.minStock),
      },
      period: { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) },
      openingBalance: Number(opening),
      closingBalance: Number(running),
      totalIn: Number(totalIn),
      totalOut: Number(totalOut),
      rows,
    };
  }

  /** Reexpone la cartera por edades para que los exportadores tengan una sola fuente. */
  aging(organizationId: string, direction: PaymentDirection, farmId?: string) {
    return this.receivables.aging(organizationId, { direction, farmId });
  }

  /**
   * Resumen de IVA del periodo: generado en ventas contra descontable en
   * compras, desglosado POR TARIFA — que es como lo pide la declaración, no
   * como un único total agregado.
   *
   * Solo entran compras CONFIRMED: un borrador no da derecho a descuento.
   * Advertencia de alcance: esto ordena la información para el contador, no
   * liquida el impuesto (no contempla retenciones, prorrateo de IVA común a
   * operaciones gravadas y excluidas, ni ajustes por devoluciones).
   */
  async taxSummary(
    organizationId: string,
    params: { from?: string; to?: string; farmId?: string } = {},
  ) {
    const { start, end } = resolveRange(params.from, params.to);
    const farm = params.farmId ? { farmId: params.farmId } : {};

    const [sales, purchases] = await Promise.all([
      this.prisma.sale.groupBy({
        by: ['taxRate'],
        where: { organizationId, ...farm, saleDate: { gte: start, lte: end } },
        _sum: { subtotal: true, taxAmount: true, totalAmount: true },
        _count: { _all: true },
      }),
      this.prisma.purchase.groupBy({
        by: ['taxRate'],
        where: {
          organizationId,
          ...farm,
          status: 'CONFIRMED',
          purchaseDate: { gte: start, lte: end },
        },
        _sum: { subtotal: true, taxAmount: true, totalAmount: true },
        _count: { _all: true },
      }),
    ]);

    const shape = (
      rows: Array<{
        taxRate: Prisma.Decimal;
        _sum: {
          subtotal: Prisma.Decimal | null;
          taxAmount: Prisma.Decimal | null;
          totalAmount: Prisma.Decimal | null;
        };
        _count: { _all: number };
      }>,
    ) => {
      const lines = rows
        .map((r) => ({
          taxRate: Number(r.taxRate),
          documentCount: r._count._all,
          base: Number(r._sum.subtotal ?? 0),
          tax: Number(r._sum.taxAmount ?? 0),
          total: Number(r._sum.totalAmount ?? 0),
        }))
        .sort((a, b) => a.taxRate - b.taxRate);
      return {
        lines,
        base: lines.reduce((a, l) => a + l.base, 0),
        tax: lines.reduce((a, l) => a + l.tax, 0),
        total: lines.reduce((a, l) => a + l.total, 0),
        documentCount: lines.reduce((a, l) => a + l.documentCount, 0),
      };
    };

    const generated = shape(sales);
    const deductible = shape(purchases);
    const balance = generated.tax - deductible.tax;

    return {
      period: { from: start.toISOString().slice(0, 10), to: end.toISOString().slice(0, 10) },
      generated,
      deductible,
      balance,
      // Positivo = a pagar a la DIAN; negativo = saldo a favor.
      balanceLabel: balance >= 0 ? 'A pagar' : 'Saldo a favor',
    };
  }
}
