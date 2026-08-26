import { Injectable, BadRequestException, NotFoundException } from '@nestjs/common';
import { Prisma, SaleType, PaymentStatus } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import {
  resolveListWindow,
  buildPageFromWindow,
} from '../../common/pagination/paginate.util';
import { CreateSaleDto } from './dto/sale.dto';
import { applyTax } from '../../common/money/tax.util';

@Injectable()
export class SalesService {
  constructor(private readonly prisma: PrismaService) {}

  async list(
    organizationId: string,
    params: {
      farmId?: string;
      saleType?: SaleType;
      from?: string;
      to?: string;
      counterpartyId?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    const where: Prisma.SaleWhereInput = {
      organizationId,
      ...(params.farmId ? { farmId: params.farmId } : {}),
      ...(params.saleType ? { saleType: params.saleType } : {}),
      ...(params.counterpartyId ? { counterpartyId: params.counterpartyId } : {}),
      ...(params.from || params.to
        ? {
            saleDate: {
              ...(params.from ? { gte: new Date(params.from) } : {}),
              ...(params.to ? { lte: new Date(params.to) } : {}),
            },
          }
        : {}),
    };
    // Sobre uniforme { data, meta }. Sin page/limit → mismo comportamiento previo
    // (hasta 100 en una página, igual que el take anterior); con ellos → paginación real.
    const w = resolveListWindow(params, 100);
    const [data, total] = await this.prisma.$transaction([
      this.prisma.sale.findMany({
        where,
        orderBy: { saleDate: 'desc' },
        skip: w.skip,
        take: w.take,
        include: {
          counterparty: { select: { id: true, legalName: true } },
          items: true,
        },
      }),
      this.prisma.sale.count({ where }),
    ]);
    return buildPageFromWindow(data, total, w);
  }

  async findOne(id: string, organizationId: string) {
    const sale = await this.prisma.sale.findFirst({
      where: { id, organizationId },
      include: {
        counterparty: true,
        items: true,
      },
    });
    if (!sale) throw new NotFoundException('Venta no encontrada');
    return sale;
  }

  async create(organizationId: string, dto: CreateSaleDto) {
    // Validar que la finca pertenezca a la organización (evita etiquetar ventas
    // con el farmId de otro tenant).
    if (dto.farmId) {
      const farm = await this.prisma.farm.findFirst({
        where: { id: dto.farmId, organizationId },
        select: { id: true },
      });
      if (!farm) throw new NotFoundException('Finca no encontrada');
    }

    // Validar que la contraparte pertenezca a la organización. Sin esto se
    // podía etiquetar una venta con el tercero de otro tenant pasando su UUID.
    let counterparty: { id: string; paymentTermDays: number; creditLimit: Prisma.Decimal | null } | null = null;
    if (dto.counterpartyId) {
      counterparty = await this.prisma.counterparty.findFirst({
        where: { id: dto.counterpartyId, organizationId },
        select: { id: true, paymentTermDays: true, creditLimit: true },
      });
      if (!counterparty) throw new NotFoundException('Tercero no encontrado');
    }

    // Condiciones de pago: el plazo del tercero manda, salvo que el DTO lo
    // sobrescriba explícitamente. Sin tercero, la venta es de contado.
    const termDays = dto.paymentTermDays ?? counterparty?.paymentTermDays ?? 0;
    const onCredit = termDays > 0;

    // La base gravable se recalcula desde cantidad × precio y el impuesto se
    // deriva de la tarifa. El `totalAmount` que llegue en el DTO se ignora: es
    // una conveniencia del formulario, no una fuente de verdad — aceptarlo
    // permitiría facturar un total que no corresponde a lo vendido.
    const base = dto.subtotal ?? dto.quantity * dto.unitPrice;
    const taxed = applyTax(base, dto.taxRate ?? 0);
    const total = taxed.totalAmount;
    const dueDate = onCredit
      ? new Date(new Date(dto.saleDate).getTime() + termDays * 86_400_000)
      : null;

    // Cupo de crédito: se valida contra el saldo abierto REAL del tercero, no
    // contra un campo cacheado que se desincronizaría con cada abono.
    if (onCredit && counterparty?.creditLimit) {
      const open = await this.prisma.sale.aggregate({
        where: {
          organizationId,
          counterpartyId: counterparty.id,
          paymentStatus: { in: [PaymentStatus.PENDING, PaymentStatus.PARTIAL] },
        },
        _sum: { totalAmount: true, paidAmount: true },
      });
      const currentDebt = new Prisma.Decimal(open._sum.totalAmount ?? 0).minus(
        open._sum.paidAmount ?? 0,
      );
      const projected = currentDebt.plus(total);
      if (projected.greaterThan(counterparty.creditLimit)) {
        throw new BadRequestException(
          `Cupo de crédito excedido: saldo actual ${currentDebt} + venta ${total} = ${projected}, cupo ${counterparty.creditLimit}`,
        );
      }
    }

    // Validar que animales en items no estén en retiro
    const animalIds = (dto.items ?? []).map((i) => i.animalId).filter(Boolean) as string[];
    if (animalIds.length > 0) {
      const today = new Date();
      const animalsInWithhold = await this.prisma.animal.findMany({
        where: {
          id: { in: animalIds },
          organizationId,
          OR: [
            { meatWithholdUntil: { gte: today } },
            { milkWithholdUntil: { gte: today } },
          ],
        },
        select: {
          id: true,
          officialTag: true,
          privateTag: true,
          name: true,
          meatWithholdUntil: true,
        },
      });
      if (animalsInWithhold.length > 0 && dto.saleType !== SaleType.BREEDING_ANIMAL) {
        const labels = animalsInWithhold.map(
          (a) => a.officialTag ?? a.privateTag ?? a.name ?? a.id.slice(0, 8),
        );
        throw new BadRequestException(
          `No se puede vender (período de retiro activo): ${labels.join(', ')}`,
        );
      }
    }

    return this.prisma.$transaction(async (tx) => {
      const sale = await tx.sale.create({
        data: {
          organizationId,
          farmId: dto.farmId,
          counterpartyId: dto.counterpartyId,
          saleType: dto.saleType,
          saleDate: new Date(dto.saleDate),
          quantity: dto.quantity,
          unit: dto.unit,
          unitPrice: dto.unitPrice,
          subtotal: taxed.subtotal,
          taxRate: taxed.taxRate,
          taxAmount: taxed.taxAmount,
          totalAmount: taxed.totalAmount,
          // De contado la venta nace saldada; a crédito nace como CxC viva.
          paidAmount: onCredit ? 0 : total,
          paymentStatus: onCredit ? PaymentStatus.PENDING : PaymentStatus.PAID,
          dueDate,
          paymentMethod: dto.paymentMethod,
          invoiceNumber: dto.invoiceNumber,
          notes: dto.notes,
          items: dto.items?.length
            ? {
                create: dto.items.map((i) => ({
                  animalId: i.animalId,
                  description: i.description,
                  weightKg: i.weightKg,
                  unitPrice: i.unitPrice,
                  totalAmount: i.totalAmount,
                })),
              }
            : undefined,
        },
        include: { items: true, counterparty: true },
      });

      // Marcar animales vendidos como inactivos (excepto si es BREEDING_ANIMAL)
      if (animalIds.length > 0 && dto.saleType !== SaleType.BREEDING_ANIMAL) {
        await tx.animal.updateMany({
          where: { id: { in: animalIds }, organizationId },
          data: { isActive: false },
        });
        // NO convertir a createMany: animal_events tiene un trigger BEFORE INSERT
        // FOR EACH ROW que asigna sequence + cadena de hash SHA256 leyendo la última
        // fila del animal. Un INSERT multi-fila no expondría las filas previas de la
        // misma sentencia, rompiendo la cadena (aquí cada animal es distinto, pero se
        // mantiene fila por fila por consistencia y seguridad del event store).
        for (const animalId of animalIds) {
          await tx.animalEvent.create({
            data: {
              animalId,
              organizationId,
              eventType: 'SALE',
              eventDate: new Date(dto.saleDate),
              data: {
                saleId: sale.id,
                saleType: dto.saleType,
                totalAmount: Number(total),
              },
              notes: dto.notes,
            },
          });
        }
      }

      // Movimiento financiero de ingreso. Se crea SIEMPRE, también en ventas a
      // crédito: el ingreso se reconoce al emitir la venta (causación), no al
      // recaudar. Por eso los abonos de ReceivablesService no crean movimientos:
      // duplicarían el ingreso.
      await tx.financialMovement.create({
        data: {
          organizationId,
          farmId: dto.farmId,
          type: 'INCOME',
          category: this.saleTypeToCategory(dto.saleType),
          amount: total,
          txDate: new Date(dto.saleDate),
          description: `Venta — ${this.saleTypeToCategory(dto.saleType)}`,
          reference: dto.invoiceNumber,
        },
      });

      return sale;
    });
  }

  async remove(id: string, organizationId: string) {
    await this.findOne(id, organizationId);
    return this.prisma.sale.delete({ where: { id } });
  }

  async profitability(organizationId: string, farmId?: string) {
    const today = new Date();
    const yearStart = new Date(today.getFullYear(), 0, 1);
    const saleWhere: Prisma.SaleWhereInput = {
      organizationId,
      ...(farmId ? { farmId } : {}),
      saleDate: { gte: yearStart },
    };

    // Antes: findMany YTD sin límite + reduce en memoria. Ahora: groupBy por tipo
    // (suma + conteo) en la base, y un count agregado de ítems para los animales
    // vendidos (tipos pecuarios). Evita materializar todas las ventas del año.
    const [grouped, expenses, animalsSoldCount] = await Promise.all([
      this.prisma.sale.groupBy({
        by: ['saleType'],
        where: saleWhere,
        _sum: { totalAmount: true },
        _count: { _all: true },
      }),
      this.prisma.financialMovement.aggregate({
        _sum: { amount: true },
        where: {
          organizationId,
          type: 'EXPENSE',
          ...(farmId ? { farmId } : {}),
          txDate: { gte: yearStart },
        },
      }),
      this.prisma.saleItem.count({
        where: {
          sale: { ...saleWhere, saleType: { in: ['LIVE_CATTLE', 'CARCASS', 'BREEDING_ANIMAL'] } },
        },
      }),
    ]);

    const byType: Record<string, number> = {};
    let totalRevenue = 0;
    let salesCount = 0;
    for (const g of grouped) {
      const amount = Number(g._sum.totalAmount ?? 0);
      byType[g.saleType] = amount;
      totalRevenue += amount;
      salesCount += g._count._all;
    }
    const totalExpense = Number(expenses._sum.amount ?? 0);

    return {
      ytdRevenue: totalRevenue,
      ytdExpense: totalExpense,
      ytdProfit: totalRevenue - totalExpense,
      profitMarginPercent:
        totalRevenue > 0 ? +(((totalRevenue - totalExpense) / totalRevenue) * 100).toFixed(1) : null,
      revenueByType: byType,
      salesCount,
      animalsSold: animalsSoldCount,
    };
  }

  private saleTypeToCategory(t: SaleType): string {
    return {
      MILK: 'Venta de leche',
      LIVE_CATTLE: 'Venta carne en pie',
      CARCASS: 'Venta carne en canal',
      BREEDING_ANIMAL: 'Venta animal reproductor',
      OTHER: 'Otras ventas',
    }[t];
  }
}
