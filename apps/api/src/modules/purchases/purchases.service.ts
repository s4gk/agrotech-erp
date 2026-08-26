import {
  Injectable,
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import {
  Prisma,
  PaymentStatus,
  PurchaseStatus,
  SupplyTransactionType,
} from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';
import { CreatePurchaseDto, UpdatePurchaseDto } from './dto/purchase.dto';
import { applyTax } from '../../common/money/tax.util';

const D = Prisma.Decimal;

/**
 * Compras a proveedor.
 *
 * Ciclo de vida: DRAFT → CONFIRMED → (CANCELLED).
 *
 * El borrador no tiene ningún efecto: se puede editar y borrar libremente.
 * CONFIRMAR es el hecho económico, y aplica tres cosas de forma atómica:
 *   1. entrada de inventario por cada ítem ligado a un insumo,
 *   2. movimiento financiero de egreso (causación, igual que la venta),
 *   3. la cuenta por pagar, viva hasta que los abonos la salden.
 * Si cualquiera falla, no se aplica ninguna: antes de esto, una entrada de
 * stock aparecía de la nada, sin proveedor, factura ni contrapartida contable.
 */
@Injectable()
export class PurchasesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    organizationId: string,
    params: {
      farmId?: string;
      counterpartyId?: string;
      status?: PurchaseStatus;
      paymentStatus?: PaymentStatus;
      from?: string;
      to?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const where: Prisma.PurchaseWhereInput = {
      organizationId,
      ...(params.farmId ? { farmId: params.farmId } : {}),
      ...(params.counterpartyId ? { counterpartyId: params.counterpartyId } : {}),
      ...(params.status ? { status: params.status } : {}),
      ...(params.paymentStatus ? { paymentStatus: params.paymentStatus } : {}),
      ...(params.from || params.to
        ? {
            purchaseDate: {
              ...(params.from ? { gte: new Date(params.from) } : {}),
              ...(params.to ? { lte: new Date(params.to) } : {}),
            },
          }
        : {}),
    };
    const w = resolveListWindow(params, 100);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.purchase.findMany({
        where,
        orderBy: [{ purchaseDate: 'desc' }, { createdAt: 'desc' }],
        skip: w.skip,
        take: w.take,
        include: {
          counterparty: { select: { id: true, legalName: true } },
          items: true,
        },
      }),
      this.prisma.purchase.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  async findOne(id: string, organizationId: string) {
    const purchase = await this.prisma.purchase.findFirst({
      where: { id, organizationId },
      include: {
        counterparty: true,
        items: { include: { supply: { select: { id: true, name: true, unit: true } } } },
        allocations: true,
      },
    });
    if (!purchase) throw new NotFoundException('Compra no encontrada');
    return purchase;
  }

  /**
   * Los totales SIEMPRE se recalculan desde los ítems. Aceptar un total enviado
   * por el cliente permitiría registrar una factura de $10M con ítems por $1M.
   */
  private computeTotals(
    items: Array<{ quantity: number; unitPrice: number }>,
    taxRate = 0,
  ) {
    const subtotal = items.reduce(
      (acc, i) => acc.plus(new D(i.quantity).times(i.unitPrice)),
      new D(0),
    );
    return applyTax(subtotal, taxRate);
  }

  /** Valida finca, proveedor e insumos, y resuelve el plazo de pago. */
  private async resolveRefs(
    organizationId: string,
    dto: { farmId?: string; counterpartyId?: string; paymentTermDays?: number; items?: Array<{ supplyId?: string }> },
  ) {
    if (dto.farmId) {
      const farm = await this.prisma.farm.findFirst({
        where: { id: dto.farmId, organizationId },
        select: { id: true },
      });
      if (!farm) throw new NotFoundException('Finca no encontrada');
    }

    let termDays = dto.paymentTermDays ?? 0;
    if (dto.counterpartyId) {
      const cp = await this.prisma.counterparty.findFirst({
        where: { id: dto.counterpartyId, organizationId },
        select: { id: true, paymentTermDays: true },
      });
      if (!cp) throw new NotFoundException('Proveedor no encontrado');
      termDays = dto.paymentTermDays ?? cp.paymentTermDays;
    }

    // Todos los insumos referenciados deben ser de la organización: si no, la
    // confirmación incrementaría el stock de otro tenant.
    const supplyIds = [
      ...new Set((dto.items ?? []).map((i) => i.supplyId).filter(Boolean) as string[]),
    ];
    if (supplyIds.length > 0) {
      const found = await this.prisma.supply.count({
        where: { id: { in: supplyIds }, organizationId, isActive: true },
      });
      if (found !== supplyIds.length) {
        throw new BadRequestException('Algún insumo no existe o no pertenece a la organización');
      }
    }

    return { termDays };
  }

  async create(organizationId: string, dto: CreatePurchaseDto) {
    const { termDays } = await this.resolveRefs(organizationId, dto);
    const taxed = this.computeTotals(dto.items, dto.taxRate);
    const purchaseDate = new Date(dto.purchaseDate);
    const dueDate =
      termDays > 0
        ? new Date(purchaseDate.getTime() + termDays * 86_400_000)
        : null;

    return this.prisma.purchase.create({
      data: {
        organizationId,
        farmId: dto.farmId,
        counterpartyId: dto.counterpartyId,
        purchaseDate,
        dueDate,
        invoiceNumber: dto.invoiceNumber,
        subtotal: taxed.subtotal,
        taxRate: taxed.taxRate,
        taxAmount: taxed.taxAmount,
        totalAmount: taxed.totalAmount,
        // Nace como borrador: sin efecto en inventario ni en resultados.
        status: PurchaseStatus.DRAFT,
        paymentStatus: PaymentStatus.PENDING,
        notes: dto.notes,
        items: {
          create: dto.items.map((i) => ({
            supplyId: i.supplyId,
            description: i.description,
            quantity: new D(i.quantity),
            unit: i.unit ?? 'UN',
            unitPrice: new D(i.unitPrice),
            totalAmount: new D(i.quantity).times(i.unitPrice),
          })),
        },
      },
      include: { items: true, counterparty: { select: { id: true, legalName: true } } },
    });
  }

  async update(id: string, organizationId: string, dto: UpdatePurchaseDto) {
    const existing = await this.findOne(id, organizationId);
    if (existing.status !== PurchaseStatus.DRAFT) {
      throw new ConflictException(
        'Solo se puede editar una compra en borrador. Anula la compra y crea una nueva.',
      );
    }

    const { termDays } = await this.resolveRefs(organizationId, {
      counterpartyId: dto.counterpartyId ?? existing.counterpartyId ?? undefined,
      paymentTermDays: dto.paymentTermDays,
      items: dto.items,
    });

    const items = dto.items;
    const purchaseDate = dto.purchaseDate ? new Date(dto.purchaseDate) : existing.purchaseDate;
    const taxRate = dto.taxRate ?? Number(existing.taxRate);

    return this.prisma.$transaction(async (tx) => {
      let totals: ReturnType<typeof this.computeTotals> | null = null;
      if (items) {
        await tx.purchaseItem.deleteMany({ where: { purchaseId: id } });
        totals = this.computeTotals(items, taxRate);
        await tx.purchaseItem.createMany({
          data: items.map((i) => ({
            purchaseId: id,
            supplyId: i.supplyId,
            description: i.description,
            quantity: new D(i.quantity),
            unit: i.unit ?? 'UN',
            unitPrice: new D(i.unitPrice),
            totalAmount: new D(i.quantity).times(i.unitPrice),
          })),
        });
      } else if (dto.taxRate !== undefined) {
        // Cambió solo la tarifa: se recalcula el impuesto sobre la misma base.
        totals = applyTax(existing.subtotal, taxRate);
      }

      const dueDate =
        termDays > 0 ? new Date(purchaseDate.getTime() + termDays * 86_400_000) : null;

      return tx.purchase.update({
        where: { id },
        data: {
          counterpartyId: dto.counterpartyId ?? undefined,
          purchaseDate,
          dueDate,
          invoiceNumber: dto.invoiceNumber ?? undefined,
          notes: dto.notes ?? undefined,
          ...(totals
            ? {
                subtotal: totals.subtotal,
                taxRate: totals.taxRate,
                taxAmount: totals.taxAmount,
                totalAmount: totals.totalAmount,
              }
            : {}),
        },
        include: { items: true, counterparty: { select: { id: true, legalName: true } } },
      });
    });
  }

  /**
   * Aplica la compra: inventario + egreso + CxP, todo o nada.
   * Es idempotente por diseño: solo transiciona desde DRAFT, así que un doble
   * clic o un reintento de red no duplica el stock ni el gasto.
   */
  async confirm(id: string, organizationId: string) {
    return this.prisma.$transaction(async (tx) => {
      // Bloquea la fila para que dos confirmaciones simultáneas no pasen ambas
      // la comprobación de estado antes de que ninguna la haya cambiado.
      const locked = await tx.$queryRaw<Array<{ id: string; status: PurchaseStatus }>>`
        SELECT id, status FROM "purchases"
         WHERE id = ${id}::uuid AND organization_id = ${organizationId}::uuid
         FOR UPDATE
      `;
      if (locked.length === 0) throw new NotFoundException('Compra no encontrada');
      if (locked[0].status !== PurchaseStatus.DRAFT) {
        throw new ConflictException(
          `La compra ya está en estado ${locked[0].status}; solo se confirma un borrador`,
        );
      }

      const purchase = await tx.purchase.findUniqueOrThrow({
        where: { id },
        include: { items: true, counterparty: { select: { legalName: true } } },
      });

      // 1. Entrada de inventario por cada ítem ligado a un insumo.
      for (const item of purchase.items) {
        if (!item.supplyId) continue;
        await tx.supply.update({
          where: { id: item.supplyId },
          data: {
            currentStock: { increment: item.quantity },
            // El último costo de compra actualiza el precio de referencia del
            // insumo. No es costeo promedio todavía — eso llega con el kardex
            // valorizado — pero evita que el maestro quede con precios fósiles.
            unitPrice: item.unitPrice,
          },
        });
        await tx.supplyTransaction.create({
          data: {
            organizationId,
            supplyId: item.supplyId,
            type: SupplyTransactionType.IN,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            reason: 'Compra a proveedor',
            reference: purchase.invoiceNumber ?? `Compra ${purchase.id.slice(0, 8)}`,
            txDate: purchase.purchaseDate,
          },
        });
      }

      // 2. Egreso por causación, simétrico al ingreso de la venta.
      await tx.financialMovement.create({
        data: {
          organizationId,
          farmId: purchase.farmId,
          type: 'EXPENSE',
          category: 'Compra de insumos',
          amount: purchase.totalAmount,
          txDate: purchase.purchaseDate,
          description: `Compra — ${purchase.counterparty?.legalName ?? 'proveedor sin asignar'}`,
          reference: purchase.invoiceNumber,
        },
      });

      // 3. Cuenta por pagar. Sin plazo (dueDate null) la compra es de contado y
      //    nace saldada: no tendría sentido dejarla en la cartera de proveedores.
      const onCredit = purchase.dueDate !== null;
      return tx.purchase.update({
        where: { id },
        data: {
          status: PurchaseStatus.CONFIRMED,
          paidAmount: onCredit ? new D(0) : purchase.totalAmount,
          paymentStatus: onCredit ? PaymentStatus.PENDING : PaymentStatus.PAID,
        },
        include: { items: true, counterparty: { select: { id: true, legalName: true } } },
      });
    });
  }

  /**
   * Anula la compra. Desde DRAFT es un cambio de estado sin más; desde
   * CONFIRMED hay que revertir lo aplicado, y solo se permite si nadie le ha
   * abonado todavía: revertir una factura con pagos cruzados dejaría abonos
   * huérfanos apuntando a un documento anulado.
   */
  async cancel(id: string, organizationId: string) {
    return this.prisma.$transaction(async (tx) => {
      const locked = await tx.$queryRaw<Array<{ id: string; status: PurchaseStatus }>>`
        SELECT id, status FROM "purchases"
         WHERE id = ${id}::uuid AND organization_id = ${organizationId}::uuid
         FOR UPDATE
      `;
      if (locked.length === 0) throw new NotFoundException('Compra no encontrada');
      if (locked[0].status === PurchaseStatus.CANCELLED) {
        throw new ConflictException('La compra ya está anulada');
      }

      const purchase = await tx.purchase.findUniqueOrThrow({
        where: { id },
        include: { items: true, counterparty: { select: { legalName: true } } },
      });

      if (locked[0].status === PurchaseStatus.CONFIRMED) {
        if (new D(purchase.paidAmount).greaterThan(0)) {
          throw new ConflictException(
            'La compra tiene abonos aplicados. Reversa los abonos antes de anularla.',
          );
        }

        // Revertir inventario. Si el insumo ya se consumió, el stock no alcanza
        // para devolver la entrada: se rechaza en vez de dejar stock negativo.
        for (const item of purchase.items) {
          if (!item.supplyId) continue;
          const updated = await tx.supply.updateMany({
            where: { id: item.supplyId, currentStock: { gte: item.quantity } },
            data: { currentStock: { decrement: item.quantity } },
          });
          if (updated.count !== 1) {
            throw new ConflictException(
              `No se puede anular: el insumo "${item.description}" ya no tiene stock suficiente (se consumió).`,
            );
          }
          await tx.supplyTransaction.create({
            data: {
              organizationId,
              supplyId: item.supplyId,
              type: SupplyTransactionType.OUT,
              quantity: item.quantity,
              unitPrice: item.unitPrice,
              reason: 'Anulación de compra',
              reference: purchase.invoiceNumber ?? `Compra ${purchase.id.slice(0, 8)}`,
              txDate: new Date(),
            },
          });
        }

        // Contrapartida del egreso. Se registra como movimiento nuevo en lugar
        // de borrar el original: el libro no se reescribe, se corrige.
        await tx.financialMovement.create({
          data: {
            organizationId,
            farmId: purchase.farmId,
            type: 'INCOME',
            category: 'Anulación de compra',
            amount: purchase.totalAmount,
            txDate: new Date(),
            description: `Reversión compra — ${purchase.counterparty?.legalName ?? 'proveedor'}`,
            reference: purchase.invoiceNumber,
          },
        });
      }

      return tx.purchase.update({
        where: { id },
        data: { status: PurchaseStatus.CANCELLED, paymentStatus: PaymentStatus.VOID },
        include: { items: true },
      });
    });
  }

  async remove(id: string, organizationId: string) {
    const purchase = await this.findOne(id, organizationId);
    if (purchase.status !== PurchaseStatus.DRAFT) {
      throw new ConflictException(
        'Solo se borra un borrador. Una compra confirmada se anula, para dejar rastro.',
      );
    }
    return this.prisma.purchase.delete({ where: { id } });
  }

  /** KPIs de cabecera del módulo. */
  async summary(organizationId: string, farmId?: string) {
    const yearStart = new Date(new Date().getFullYear(), 0, 1);
    const scope: Prisma.PurchaseWhereInput = {
      organizationId,
      ...(farmId ? { farmId } : {}),
    };

    const [ytd, pending, drafts] = await Promise.all([
      this.prisma.purchase.aggregate({
        where: { ...scope, status: PurchaseStatus.CONFIRMED, purchaseDate: { gte: yearStart } },
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
      this.prisma.purchase.aggregate({
        where: {
          ...scope,
          status: PurchaseStatus.CONFIRMED,
          paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.PARTIAL] },
        },
        _sum: { totalAmount: true, paidAmount: true },
      }),
      this.prisma.purchase.count({ where: { ...scope, status: PurchaseStatus.DRAFT } }),
    ]);

    return {
      ytdTotal: Number(ytd._sum.totalAmount ?? 0),
      ytdCount: ytd._count._all,
      payableBalance: Number(
        new D(pending._sum.totalAmount ?? 0).minus(pending._sum.paidAmount ?? 0),
      ),
      draftCount: drafts,
    };
  }
}
