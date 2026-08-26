import {
  Injectable,
  BadRequestException,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  PaymentDirection,
  PaymentStatus,
  PaymentMethodKind,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';
import { CreatePaymentDto } from './dto/receivable.dto';

const D = Prisma.Decimal;
type Dec = Prisma.Decimal;

/** Documentos que todavía pueden recibir abonos. */
const OPEN_STATUSES: PaymentStatus[] = [
  PaymentStatus.PENDING,
  PaymentStatus.PARTIAL,
];

/**
 * Cartera (CxC / CxP).
 *
 * NOTA CONTABLE IMPORTANTE — por qué un abono NO crea movimiento financiero:
 * este sistema reconoce el ingreso al emitir la venta y el gasto al confirmar
 * la compra (criterio de causación, que es el que ya venía implementado en
 * `SalesService.create`). Si el recaudo volviera a crear un movimiento, los
 * ingresos se contarían dos veces y el P&G quedaría inflado. El abono, por
 * tanto, solo mueve el saldo del documento; el efecto en resultados ya ocurrió.
 * Cuando exista partida doble real, el abono será Caja/Bancos contra CxC —
 * un asiento de balance, nunca de resultados.
 */
@Injectable()
export class ReceivablesService {
  constructor(private readonly prisma: PrismaService) {}

  // ─── Abonos ────────────────────────────────────────────────────────────────

  async createPayment(organizationId: string, dto: CreatePaymentDto) {
    const counterparty = await this.prisma.counterparty.findFirst({
      where: { id: dto.counterpartyId, organizationId },
      select: { id: true, legalName: true },
    });
    if (!counterparty) throw new NotFoundException('Tercero no encontrado');

    if (dto.farmId) {
      const farm = await this.prisma.farm.findFirst({
        where: { id: dto.farmId, organizationId },
        select: { id: true },
      });
      if (!farm) throw new NotFoundException('Finca no encontrada');
    }

    const inbound = dto.direction === PaymentDirection.INBOUND;
    const amount = new D(dto.amount);

    return this.prisma.$transaction(async (tx) => {
      // Los documentos se bloquean con SELECT ... FOR UPDATE antes de leer su
      // saldo: sin esto, dos abonos concurrentes sobre la misma factura leerían
      // el mismo paid_amount y el segundo sobregiraría el documento (el CHECK
      // de la tabla lo rechazaría, pero con un 500 en vez de un mensaje claro).
      const targets = dto.allocations?.length
        ? await this.lockExplicitTargets(tx, organizationId, dto, inbound)
        : await this.lockOpenDocuments(tx, organizationId, dto.counterpartyId, inbound);

      const planned = dto.allocations?.length
        ? this.planExplicit(dto, targets)
        : this.planFifo(amount, targets);

      const allocatedTotal = planned.reduce((a, p) => a.plus(p.amount), new D(0));
      if (allocatedTotal.greaterThan(amount)) {
        throw new BadRequestException(
          `Los cruces suman ${allocatedTotal} y el abono es de ${amount}`,
        );
      }

      const payment = await tx.payment.create({
        data: {
          organizationId,
          farmId: dto.farmId,
          counterpartyId: dto.counterpartyId,
          direction: dto.direction,
          amount,
          unallocated: amount.minus(allocatedTotal),
          paidAt: new Date(dto.paidAt),
          method: dto.method ?? PaymentMethodKind.TRANSFER,
          reference: dto.reference,
          notes: dto.notes,
          allocations: {
            create: planned.map((p) => ({
              ...(inbound ? { saleId: p.id } : { purchaseId: p.id }),
              amount: p.amount,
            })),
          },
        },
        include: { allocations: true },
      });

      for (const p of planned) {
        const paid = p.paidAmount.plus(p.amount);
        const data = {
          paidAmount: paid,
          paymentStatus: paid.greaterThanOrEqualTo(p.totalAmount)
            ? PaymentStatus.PAID
            : PaymentStatus.PARTIAL,
        };
        if (inbound) {
          await tx.sale.update({ where: { id: p.id }, data });
        } else {
          await tx.purchase.update({ where: { id: p.id }, data });
        }
      }

      return payment;
    });
  }

  /** Bloquea y valida los documentos nombrados explícitamente en el DTO. */
  private async lockExplicitTargets(
    tx: Prisma.TransactionClient,
    organizationId: string,
    dto: CreatePaymentDto,
    inbound: boolean,
  ) {
    const ids = (dto.allocations ?? []).map((a) =>
      inbound ? a.saleId : a.purchaseId,
    );
    if (ids.some((id) => !id)) {
      throw new BadRequestException(
        inbound
          ? 'Un abono INBOUND solo puede cruzarse contra ventas (saleId)'
          : 'Un pago OUTBOUND solo puede cruzarse contra compras (purchaseId)',
      );
    }
    const unique = [...new Set(ids as string[])];
    if (unique.length !== ids.length) {
      throw new BadRequestException('Hay documentos repetidos en los cruces');
    }

    const docs = await this.lockDocuments(tx, {
      organizationId,
      counterpartyId: dto.counterpartyId,
      inbound,
      ids: unique,
    });
    if (docs.length !== unique.length) {
      throw new BadRequestException(
        'Algún documento no existe, no pertenece al tercero, o ya está saldado/anulado',
      );
    }
    return docs;
  }

  /** Bloquea todos los documentos abiertos del tercero, del más antiguo al más nuevo. */
  private lockOpenDocuments(
    tx: Prisma.TransactionClient,
    organizationId: string,
    counterpartyId: string,
    inbound: boolean,
  ) {
    return this.lockDocuments(tx, { organizationId, counterpartyId, inbound });
  }

  private async lockDocuments(
    tx: Prisma.TransactionClient,
    opts: {
      organizationId: string;
      counterpartyId: string;
      inbound: boolean;
      ids?: string[];
    },
  ): Promise<
    Array<{ id: string; totalAmount: Dec; paidAmount: Dec; docDate: Date }>
  > {
    const table = opts.inbound ? 'sales' : 'purchases';
    const dateCol = opts.inbound ? 'sale_date' : 'purchase_date';
    // `table`/`dateCol` salen de un booleano interno, nunca de la petición:
    // no hay superficie de inyección en el Prisma.raw.
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        total_amount: Dec;
        paid_amount: Dec;
        doc_date: Date;
      }>
    >`
      SELECT id, total_amount, paid_amount, ${Prisma.raw(dateCol)} AS doc_date
        FROM ${Prisma.raw(`"${table}"`)}
       WHERE organization_id = ${opts.organizationId}::uuid
         AND counterparty_id = ${opts.counterpartyId}::uuid
         AND payment_status IN ('PENDING', 'PARTIAL')
         ${opts.ids ? Prisma.sql`AND id = ANY(${opts.ids}::uuid[])` : Prisma.empty}
       ORDER BY ${Prisma.raw(dateCol)} ASC, id ASC
       FOR UPDATE
    `;
    return rows.map((r) => ({
      id: r.id,
      totalAmount: new D(r.total_amount),
      paidAmount: new D(r.paid_amount),
      docDate: r.doc_date,
    }));
  }

  private planExplicit(
    dto: CreatePaymentDto,
    targets: Array<{ id: string; totalAmount: Dec; paidAmount: Dec }>,
  ) {
    const byId = new Map(targets.map((t) => [t.id, t]));
    return (dto.allocations ?? []).map((a) => {
      const id = (dto.direction === PaymentDirection.INBOUND
        ? a.saleId
        : a.purchaseId) as string;
      const doc = byId.get(id)!;
      const amount = new D(a.amount);
      const balance = doc.totalAmount.minus(doc.paidAmount);
      if (amount.greaterThan(balance)) {
        throw new BadRequestException(
          `El cruce de ${amount} excede el saldo de ${balance} del documento ${id}`,
        );
      }
      return { ...doc, amount };
    });
  }

  /** Aplica el abono a los documentos más antiguos hasta agotarlo. */
  private planFifo(
    amount: Dec,
    targets: Array<{ id: string; totalAmount: Dec; paidAmount: Dec }>,
  ) {
    let left = amount;
    const planned: Array<{
      id: string;
      totalAmount: Dec;
      paidAmount: Dec;
      amount: Dec;
    }> = [];
    for (const doc of targets) {
      if (left.lessThanOrEqualTo(0)) break;
      const balance = doc.totalAmount.minus(doc.paidAmount);
      if (balance.lessThanOrEqualTo(0)) continue;
      const take = Prisma.Decimal.min(left, balance);
      planned.push({ ...doc, amount: take });
      left = left.minus(take);
    }
    // Lo que sobre queda como `unallocated`: un abono a cuenta, aplicable después.
    return planned;
  }

  async listPayments(
    organizationId: string,
    params: {
      direction?: PaymentDirection;
      counterpartyId?: string;
      from?: string;
      to?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const where: Prisma.PaymentWhereInput = {
      organizationId,
      ...(params.direction ? { direction: params.direction } : {}),
      ...(params.counterpartyId ? { counterpartyId: params.counterpartyId } : {}),
      ...(params.from || params.to
        ? {
            paidAt: {
              ...(params.from ? { gte: new Date(params.from) } : {}),
              ...(params.to ? { lte: new Date(params.to) } : {}),
            },
          }
        : {}),
    };
    const w = resolveListWindow(params, 100);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.payment.findMany({
        where,
        orderBy: [{ paidAt: 'desc' }, { createdAt: 'desc' }],
        skip: w.skip,
        take: w.take,
        include: {
          counterparty: { select: { id: true, legalName: true } },
          allocations: true,
        },
      }),
      this.prisma.payment.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  // ─── Reportes ──────────────────────────────────────────────────────────────

  /**
   * Cartera por edades. Los tramos se calculan contra `asOf` (por defecto hoy)
   * y NO contra un estado almacenado: "vencido" es una función de la fecha en
   * que se pregunta, así que se deriva en la consulta.
   */
  async aging(
    organizationId: string,
    params: {
      direction?: PaymentDirection;
      asOf?: string;
      farmId?: string;
    } = {},
  ) {
    const direction = params.direction ?? PaymentDirection.INBOUND;
    const inbound = direction === PaymentDirection.INBOUND;
    const asOf = params.asOf ? new Date(params.asOf) : new Date();
    const table = inbound ? 'sales' : 'purchases';
    const dateCol = inbound ? 'sale_date' : 'purchase_date';

    const rows = await this.prisma.$queryRaw<
      Array<{
        counterparty_id: string | null;
        legal_name: string | null;
        doc_count: bigint;
        total: Dec;
        current: Dec;
        d1_30: Dec;
        d31_60: Dec;
        d61_90: Dec;
        d90_plus: Dec;
        oldest_due: Date | null;
      }>
    >`
      WITH open_docs AS (
        SELECT d.counterparty_id,
               d.total_amount - d.paid_amount AS balance,
               -- Sin fecha de vencimiento el documento se considera corriente:
               -- no se puede vencer algo cuyo plazo nadie pactó.
               CASE WHEN d.due_date IS NULL THEN 0
                    ELSE GREATEST(0, ${asOf}::date - d.due_date) END AS days_overdue,
               d.due_date
          FROM ${Prisma.raw(`"${table}"`)} d
         WHERE d.organization_id = ${organizationId}::uuid
           AND d.payment_status IN ('PENDING', 'PARTIAL')
           AND d.${Prisma.raw(dateCol)} <= ${asOf}::date
           AND d.total_amount > d.paid_amount
           ${params.farmId ? Prisma.sql`AND d.farm_id = ${params.farmId}::uuid` : Prisma.empty}
           ${inbound ? Prisma.empty : Prisma.sql`AND d.status = 'CONFIRMED'`}
      )
      SELECT o.counterparty_id,
             c.legal_name,
             COUNT(*)                                                          AS doc_count,
             SUM(o.balance)                                                    AS total,
             SUM(CASE WHEN o.days_overdue = 0                       THEN o.balance ELSE 0 END) AS current,
             SUM(CASE WHEN o.days_overdue BETWEEN 1  AND 30         THEN o.balance ELSE 0 END) AS d1_30,
             SUM(CASE WHEN o.days_overdue BETWEEN 31 AND 60         THEN o.balance ELSE 0 END) AS d31_60,
             SUM(CASE WHEN o.days_overdue BETWEEN 61 AND 90         THEN o.balance ELSE 0 END) AS d61_90,
             SUM(CASE WHEN o.days_overdue > 90                      THEN o.balance ELSE 0 END) AS d90_plus,
             MIN(o.due_date) FILTER (WHERE o.days_overdue > 0)                 AS oldest_due
        FROM open_docs o
        LEFT JOIN counterparties c ON c.id = o.counterparty_id
       GROUP BY o.counterparty_id, c.legal_name
       ORDER BY SUM(o.balance) DESC
    `;

    const buckets = rows.map((r) => ({
      counterpartyId: r.counterparty_id,
      legalName: r.legal_name ?? 'Sin tercero',
      docCount: Number(r.doc_count),
      total: Number(r.total),
      current: Number(r.current),
      d1_30: Number(r.d1_30),
      d31_60: Number(r.d31_60),
      d61_90: Number(r.d61_90),
      d90Plus: Number(r.d90_plus),
      oldestDueDate: r.oldest_due,
      daysOverdue: r.oldest_due
        ? Math.floor(
            (asOf.getTime() - new Date(r.oldest_due).getTime()) / 86_400_000,
          )
        : 0,
    }));

    const sum = (k: keyof (typeof buckets)[number]) =>
      buckets.reduce((a, b) => a + (b[k] as number), 0);
    const total = sum('total');
    const overdue = total - sum('current');

    return {
      direction,
      asOf: asOf.toISOString().slice(0, 10),
      totals: {
        total,
        current: sum('current'),
        d1_30: sum('d1_30'),
        d31_60: sum('d31_60'),
        d61_90: sum('d61_90'),
        d90Plus: sum('d90Plus'),
        overdue,
        overduePercent: total > 0 ? +((overdue / total) * 100).toFixed(1) : 0,
        counterpartyCount: buckets.length,
      },
      buckets,
    };
  }

  /** Estado de cuenta de un tercero: documentos abiertos + abonos recientes. */
  async statement(organizationId: string, counterpartyId: string) {
    const counterparty = await this.prisma.counterparty.findFirst({
      where: { id: counterpartyId, organizationId },
    });
    if (!counterparty) throw new NotFoundException('Tercero no encontrado');

    const [sales, purchases, payments] = await Promise.all([
      this.prisma.sale.findMany({
        where: { organizationId, counterpartyId, paymentStatus: { in: OPEN_STATUSES } },
        orderBy: { saleDate: 'asc' },
        select: {
          id: true, saleDate: true, dueDate: true, invoiceNumber: true,
          totalAmount: true, paidAmount: true, paymentStatus: true, saleType: true,
        },
      }),
      this.prisma.purchase.findMany({
        where: {
          organizationId, counterpartyId,
          paymentStatus: { in: OPEN_STATUSES }, status: 'CONFIRMED',
        },
        orderBy: { purchaseDate: 'asc' },
        select: {
          id: true, purchaseDate: true, dueDate: true, invoiceNumber: true,
          totalAmount: true, paidAmount: true, paymentStatus: true,
        },
      }),
      this.prisma.payment.findMany({
        where: { organizationId, counterpartyId },
        orderBy: { paidAt: 'desc' },
        take: 50,
        include: { allocations: true },
      }),
    ]);

    const balanceOf = (d: { totalAmount: Prisma.Decimal; paidAmount: Prisma.Decimal }) =>
      Number(new D(d.totalAmount).minus(d.paidAmount));

    const receivable = sales.reduce((a, s) => a + balanceOf(s), 0);
    const payable = purchases.reduce((a, p) => a + balanceOf(p), 0);
    const creditLimit = counterparty.creditLimit ? Number(counterparty.creditLimit) : null;

    return {
      counterparty: {
        id: counterparty.id,
        legalName: counterparty.legalName,
        taxId: counterparty.taxId,
        kind: counterparty.kind,
        paymentTermDays: counterparty.paymentTermDays,
        creditLimit,
      },
      receivable,
      payable,
      netBalance: receivable - payable,
      creditAvailable: creditLimit !== null ? creditLimit - receivable : null,
      creditExceeded: creditLimit !== null && receivable > creditLimit,
      openSales: sales.map((s) => ({ ...s, balance: balanceOf(s) })),
      openPurchases: purchases.map((p) => ({ ...p, balance: balanceOf(p) })),
      payments,
    };
  }

  /** KPIs de cabecera para el dashboard de cartera. */
  async summary(organizationId: string, farmId?: string) {
    const [receivable, payable] = await Promise.all([
      this.aging(organizationId, { direction: PaymentDirection.INBOUND, farmId }),
      this.aging(organizationId, { direction: PaymentDirection.OUTBOUND, farmId }),
    ]);
    return {
      receivable: receivable.totals,
      payable: payable.totals,
      workingCapital: receivable.totals.total - payable.totals.total,
      topDebtors: receivable.buckets.slice(0, 5),
    };
  }
}
