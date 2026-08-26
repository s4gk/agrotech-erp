/**
 * Seed de demostración del bloque financiero-comercial (cartera y compras).
 *
 * Crea una organización aislada ("Hacienda La Esperanza — DEMO") con clientes,
 * proveedores, ventas a crédito con vencimientos escalonados, abonos parciales
 * y compras confirmadas, de modo que el reporte de cartera por edades tenga
 * saldo real en TODOS los tramos (corriente, 1-30, 31-60, 61-90, +90).
 *
 * Es IDEMPOTENTE: se identifica por el taxId de la organización demo y borra su
 * árbol de datos antes de re-sembrar. No toca ninguna otra organización.
 *
 *   pnpm --filter @agrotech/api exec ts-node prisma/seed-demo-cartera.ts
 */
import {
  PrismaClient,
  Prisma,
  CounterpartyKind,
  SaleType,
  PaymentStatus,
  PaymentDirection,
  PaymentMethodKind,
  PurchaseStatus,
  SupplyCategory,
  SupplyTransactionType,
  FarmType,
  UserRole,
} from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

const DEMO_TAX_ID = 'DEMO-900123456';
const DEMO_EMAIL = 'demo@agrotech.co';
const DEMO_PASSWORD = 'Demo2026!';

/** Fecha a N días del presente (negativo = pasado), normalizada a medianoche. */
function daysAgo(n: number): Date {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - n);
  return d;
}

const money = (n: number) => new Prisma.Decimal(n.toFixed(2));

async function wipeExistingDemo() {
  const existing = await prisma.organization.findFirst({
    where: { taxId: DEMO_TAX_ID },
    select: { id: true },
  });
  if (!existing) return;
  const orgId = existing.id;

  // Orden explícito: los hijos primero. `payment_allocations` cae en cascada con
  // sus pagos, pero se borra antes para no depender del orden de la cascada.
  await prisma.paymentAllocation.deleteMany({ where: { payment: { organizationId: orgId } } });
  await prisma.payment.deleteMany({ where: { organizationId: orgId } });
  await prisma.purchaseItem.deleteMany({ where: { purchase: { organizationId: orgId } } });
  await prisma.purchase.deleteMany({ where: { organizationId: orgId } });
  await prisma.saleItem.deleteMany({ where: { sale: { organizationId: orgId } } });
  await prisma.sale.deleteMany({ where: { organizationId: orgId } });
  await prisma.supplyTransaction.deleteMany({ where: { organizationId: orgId } });
  await prisma.supply.deleteMany({ where: { organizationId: orgId } });
  await prisma.financialMovement.deleteMany({ where: { organizationId: orgId } });
  await prisma.counterparty.deleteMany({ where: { organizationId: orgId } });
  await prisma.farm.deleteMany({ where: { organizationId: orgId } });
  await prisma.organizationUser.deleteMany({ where: { organizationId: orgId } });
  await prisma.organization.delete({ where: { id: orgId } });
  console.log('  ↳ organización demo anterior eliminada');
}

async function main() {
  console.log('▶ Sembrando demo de cartera…');
  await wipeExistingDemo();

  const org = await prisma.organization.create({
    data: {
      name: 'Hacienda La Esperanza — DEMO',
      taxId: DEMO_TAX_ID,
      country: 'CO',
      currency: 'COP',
    },
  });

  const user = await prisma.user.upsert({
    where: { email: DEMO_EMAIL },
    update: { passwordHash: await argon2.hash(DEMO_PASSWORD), isActive: true },
    create: {
      email: DEMO_EMAIL,
      passwordHash: await argon2.hash(DEMO_PASSWORD),
      firstName: 'Demo',
      lastName: 'Ganadero',
      isActive: true,
    },
  });
  await prisma.organizationUser.create({
    data: { organizationId: org.id, userId: user.id, role: UserRole.OWNER },
  });

  const farm = await prisma.farm.create({
    data: {
      organizationId: org.id,
      name: 'La Esperanza',
      municipality: 'Montería',
      department: 'Córdoba',
      hectares: new Prisma.Decimal(240),
      farmType: FarmType.DUAL_PURPOSE,
    },
  });

  // ─── Terceros ──────────────────────────────────────────────────────────────
  const clients = await Promise.all(
    [
      { legalName: 'Lácteos del Sinú S.A.S.', taxId: '900456789-1', paymentTermDays: 30, creditLimit: 60_000_000 },
      { legalName: 'Frigorífico Camagüey Ltda.', taxId: '811223344-5', paymentTermDays: 45, creditLimit: 120_000_000 },
      { legalName: 'Distribuidora El Novillo', taxId: '901112233-7', paymentTermDays: 15, creditLimit: 25_000_000 },
      { legalName: 'Supermercados La Sabana', taxId: '860099887-2', paymentTermDays: 60, creditLimit: 90_000_000 },
      { legalName: 'Carnes Premium de Córdoba', taxId: '901556677-3', paymentTermDays: 30, creditLimit: 40_000_000 },
    ].map((c) =>
      prisma.counterparty.create({
        data: {
          organizationId: org.id,
          kind: CounterpartyKind.CLIENT,
          legalName: c.legalName,
          taxId: c.taxId,
          paymentTermDays: c.paymentTermDays,
          creditLimit: money(c.creditLimit),
          city: 'Montería',
          isActive: true,
        },
      }),
    ),
  );

  const suppliers = await Promise.all(
    [
      { legalName: 'Agroinsumos del Caribe S.A.', taxId: '890334455-6', paymentTermDays: 30 },
      { legalName: 'Concentrados Nutrivaca', taxId: '900778899-1', paymentTermDays: 15 },
      { legalName: 'Veterinaria La Hacienda', taxId: '901445566-8', paymentTermDays: 0 },
    ].map((c) =>
      prisma.counterparty.create({
        data: {
          organizationId: org.id,
          kind: CounterpartyKind.SUPPLIER,
          legalName: c.legalName,
          taxId: c.taxId,
          paymentTermDays: c.paymentTermDays,
          city: 'Montería',
          isActive: true,
        },
      }),
    ),
  );

  // ─── Insumos ───────────────────────────────────────────────────────────────
  const supplies = await Promise.all(
    [
      { name: 'Concentrado lechero 18%', unit: 'BULTO', category: SupplyCategory.FEED, unitPrice: 98_000, minStock: 40, taxRate: 5 },
      { name: 'Sal mineralizada 8%', unit: 'BULTO', category: SupplyCategory.MINERAL_SALT, unitPrice: 76_500, minStock: 20, taxRate: 5 },
      { name: 'Ivermectina 1% 500ml', unit: 'FRASCO', category: SupplyCategory.MEDICATION, unitPrice: 62_000, minStock: 10, taxRate: 19 },
      { name: 'Vacuna aftosa (dosis)', unit: 'DOSIS', category: SupplyCategory.MEDICATION, unitPrice: 3_800, minStock: 200, taxRate: 19 },
    ].map((s) =>
      prisma.supply.create({
        data: {
          organizationId: org.id,
          farmId: farm.id,
          name: s.name,
          unit: s.unit,
          category: s.category,
          unitPrice: money(s.unitPrice),
          defaultTaxRate: new Prisma.Decimal(s.taxRate),
          minStock: new Prisma.Decimal(s.minStock),
          currentStock: new Prisma.Decimal(0),
        },
      }),
    ),
  );

  // ─── Ventas a crédito, escalonadas para poblar todos los tramos ────────────
  // [díasDesdeLaVenta, cliente, tipo, cantidad, precioUnitario, abonado]
  const salePlan: Array<{
    ago: number; client: number; type: SaleType; qty: number; price: number; unit: string; paid?: number;
  }> = [
    // Corriente (aún no vencidas)
    { ago: 5,   client: 0, type: SaleType.MILK,            qty: 12_400, price: 2_150, unit: 'L' },
    { ago: 10,  client: 3, type: SaleType.MILK,            qty: 9_800,  price: 2_180, unit: 'L' },
    { ago: 20,  client: 1, type: SaleType.LIVE_CATTLE,     qty: 18,     price: 3_450_000, unit: 'UN' },
    // Vencido 1–30
    { ago: 45,  client: 0, type: SaleType.MILK,            qty: 11_200, price: 2_100, unit: 'L', paid: 9_000_000 },
    { ago: 38,  client: 2, type: SaleType.CARCASS,         qty: 2_800,  price: 19_500, unit: 'KG' },
    // Vencido 31–60
    { ago: 75,  client: 4, type: SaleType.LIVE_CATTLE,     qty: 9,      price: 3_180_000, unit: 'UN', paid: 12_000_000 },
    { ago: 68,  client: 0, type: SaleType.MILK,            qty: 10_500, price: 2_080, unit: 'L' },
    // Vencido 61–90
    { ago: 118, client: 2, type: SaleType.MILK,            qty: 7_600,  price: 2_050, unit: 'L' },
    { ago: 120, client: 1, type: SaleType.BREEDING_ANIMAL, qty: 2,      price: 8_900_000, unit: 'UN' },
    // Vencido +90
    { ago: 190, client: 4, type: SaleType.CARCASS,         qty: 1_950,  price: 18_800, unit: 'KG', paid: 10_000_000 },
    { ago: 240, client: 2, type: SaleType.MILK,            qty: 6_100,  price: 1_990, unit: 'L' },
  ];

  const categoryOf: Record<SaleType, string> = {
    MILK: 'Venta de leche',
    LIVE_CATTLE: 'Venta carne en pie',
    CARCASS: 'Venta carne en canal',
    BREEDING_ANIMAL: 'Venta animal reproductor',
    OTHER: 'Otras ventas',
  };

  let invoiceSeq = 1000;
  const createdSales: Array<{ id: string; counterpartyId: string; balance: number; paid: number }> = [];

  for (const s of salePlan) {
    const client = clients[s.client];
    const saleDate = daysAgo(s.ago);
    // Tarifas de referencia: leche excluida (0%), carne gravada al 5%.
    const taxRate = s.type === 'MILK' ? 0 : 5;
    const base = s.qty * s.price;
    const taxValue = Math.round(base * taxRate) / 100;
    const total = base + taxValue;
    const dueDate = new Date(saleDate);
    dueDate.setUTCDate(dueDate.getUTCDate() + client.paymentTermDays);
    const paid = s.paid ?? 0;

    const sale = await prisma.sale.create({
      data: {
        organizationId: org.id,
        farmId: farm.id,
        counterpartyId: client.id,
        saleType: s.type,
        saleDate,
        quantity: new Prisma.Decimal(s.qty),
        unit: s.unit,
        unitPrice: money(s.price),
        subtotal: money(base),
        taxRate: new Prisma.Decimal(taxRate),
        taxAmount: money(taxValue),
        totalAmount: money(total),
        paidAmount: money(paid),
        paymentStatus: paid === 0 ? PaymentStatus.PENDING : PaymentStatus.PARTIAL,
        dueDate,
        invoiceNumber: `FV-${++invoiceSeq}`,
        paymentMethod: 'CRÉDITO',
      },
    });

    // Ingreso por causación, igual que lo hace SalesService.create.
    await prisma.financialMovement.create({
      data: {
        organizationId: org.id,
        farmId: farm.id,
        type: 'INCOME',
        category: categoryOf[s.type],
        amount: money(total),
        txDate: saleDate,
        description: `Venta — ${categoryOf[s.type]}`,
        reference: sale.invoiceNumber,
      },
    });

    // El abono parcial se registra como Payment real con su cruce, para que el
    // estado de cuenta cuadre contra los documentos y no sea un número suelto.
    if (paid > 0) {
      await prisma.payment.create({
        data: {
          organizationId: org.id,
          farmId: farm.id,
          counterpartyId: client.id,
          direction: PaymentDirection.INBOUND,
          amount: money(paid),
          unallocated: money(0),
          paidAt: daysAgo(Math.max(1, Math.floor(s.ago / 2))),
          method: PaymentMethodKind.TRANSFER,
          reference: `Abono ${sale.invoiceNumber}`,
          allocations: { create: [{ saleId: sale.id, amount: money(paid) }] },
        },
      });
    }

    createdSales.push({ id: sale.id, counterpartyId: client.id, balance: total - paid, paid });
  }

  // ─── Compras confirmadas (CxP) ─────────────────────────────────────────────
  const purchasePlan = [
    { ago: 12,  supplier: 0, items: [{ supply: 0, qty: 120, price: 92_000 }, { supply: 1, qty: 40, price: 71_000 }] },
    { ago: 40,  supplier: 1, items: [{ supply: 0, qty: 200, price: 94_500 }] },
    { ago: 85,  supplier: 0, items: [{ supply: 2, qty: 24, price: 58_000 }, { supply: 3, qty: 600, price: 3_500 }] },
    { ago: 130, supplier: 2, items: [{ supply: 2, qty: 15, price: 60_500 }] },
  ];

  let billSeq = 500;
  for (const p of purchasePlan) {
    const supplier = suppliers[p.supplier];
    const purchaseDate = daysAgo(p.ago);
    const dueDate = new Date(purchaseDate);
    dueDate.setUTCDate(dueDate.getUTCDate() + supplier.paymentTermDays);
    const purchaseTaxRate = [5, 5, 19, 19][p.items[0].supply] ?? 0;
    const purchaseBase = p.items.reduce((a, i) => a + i.qty * i.price, 0);
    const purchaseTax = Math.round(purchaseBase * purchaseTaxRate) / 100;
    const total = purchaseBase + purchaseTax;
    // El proveedor de contado ya está saldado; los de crédito quedan abiertos.
    const paid = supplier.paymentTermDays === 0 ? total : 0;

    const purchase = await prisma.purchase.create({
      data: {
        organizationId: org.id,
        farmId: farm.id,
        counterpartyId: supplier.id,
        purchaseDate,
        dueDate: supplier.paymentTermDays === 0 ? null : dueDate,
        invoiceNumber: `FC-${++billSeq}`,
        subtotal: money(purchaseBase),
        taxRate: new Prisma.Decimal(purchaseTaxRate),
        taxAmount: money(purchaseTax),
        totalAmount: money(total),
        paidAmount: money(paid),
        paymentStatus: paid >= total ? PaymentStatus.PAID : PaymentStatus.PENDING,
        status: PurchaseStatus.CONFIRMED,
        items: {
          create: p.items.map((i) => ({
            supplyId: supplies[i.supply].id,
            description: supplies[i.supply].name,
            quantity: new Prisma.Decimal(i.qty),
            unit: supplies[i.supply].unit,
            unitPrice: money(i.price),
            totalAmount: money(i.qty * i.price),
          })),
        },
      },
    });

    // Efectos de confirmar una compra: entra el inventario y sale la plata.
    for (const i of p.items) {
      await prisma.supplyTransaction.create({
        data: {
          organizationId: org.id,
          supplyId: supplies[i.supply].id,
          type: SupplyTransactionType.IN,
          quantity: new Prisma.Decimal(i.qty),
          unitPrice: money(i.price),
          reason: 'Compra a proveedor',
          reference: purchase.invoiceNumber,
          txDate: purchaseDate,
        },
      });
      await prisma.supply.update({
        where: { id: supplies[i.supply].id },
        data: { currentStock: { increment: new Prisma.Decimal(i.qty) } },
      });
    }

    await prisma.financialMovement.create({
      data: {
        organizationId: org.id,
        farmId: farm.id,
        type: 'EXPENSE',
        category: 'Compra de insumos',
        amount: money(total),
        txDate: purchaseDate,
        description: `Compra — ${supplier.legalName}`,
        reference: purchase.invoiceNumber,
      },
    });
  }

  // ─── Una compra EN BORRADOR, para demostrar la confirmación en vivo ───────
  // Queda sin aplicar a propósito: confirmarla durante el demo mueve inventario,
  // egreso y cuenta por pagar de una sola vez, que es justo lo que hay que ver.
  await prisma.purchase.create({
    data: {
      organizationId: org.id,
      farmId: farm.id,
      counterpartyId: suppliers[1].id,
      purchaseDate: daysAgo(1),
      dueDate: daysAgo(1 - suppliers[1].paymentTermDays),
      invoiceNumber: 'FC-BORRADOR-01',
      subtotal: money(150 * 96_000),
      taxRate: new Prisma.Decimal(5),
      taxAmount: money(150 * 96_000 * 0.05),
      totalAmount: money(150 * 96_000 * 1.05),
      paidAmount: money(0),
      paymentStatus: PaymentStatus.PENDING,
      status: PurchaseStatus.DRAFT,
      notes: 'Pendiente de confirmar',
      items: {
        create: [
          {
            supplyId: supplies[0].id,
            description: supplies[0].name,
            quantity: new Prisma.Decimal(150),
            unit: supplies[0].unit,
            unitPrice: money(96_000),
            totalAmount: money(150 * 96_000),
          },
        ],
      },
    },
  });

  // ─── Gastos operativos, para que el P&G no sea solo compras ────────────────
  const expenses = [
    { category: 'Nómina', amount: 18_400_000, months: 6 },
    { category: 'Combustible', amount: 2_150_000, months: 6 },
    { category: 'Mantenimiento', amount: 1_780_000, months: 6 },
    { category: 'Servicios públicos', amount: 940_000, months: 6 },
    { category: 'Transporte', amount: 3_200_000, months: 6 },
  ];
  for (const e of expenses) {
    for (let m = 0; m < e.months; m++) {
      const jitter = 1 + ((m % 3) - 1) * 0.07;
      await prisma.financialMovement.create({
        data: {
          organizationId: org.id,
          farmId: farm.id,
          type: 'EXPENSE',
          category: e.category,
          amount: money(e.amount * jitter),
          txDate: daysAgo(m * 30 + 8),
          description: `${e.category} — mes ${m + 1}`,
        },
      });
    }
  }

  const totals = await prisma.sale.aggregate({
    where: { organizationId: org.id },
    _sum: { totalAmount: true, paidAmount: true },
  });
  const open = new Prisma.Decimal(totals._sum.totalAmount ?? 0).minus(totals._sum.paidAmount ?? 0);

  console.log(`✔ Organización demo: ${org.name} (${org.id})`);
  console.log(`  Login: ${DEMO_EMAIL} / ${DEMO_PASSWORD}`);
  console.log(`  ${clients.length} clientes · ${suppliers.length} proveedores · ${createdSales.length} ventas · ${purchasePlan.length} compras`);
  console.log(`  Cartera por cobrar abierta: $${open.toFixed(0)}`);
}

main()
  .catch((e) => {
    console.error('✖ Falló el seed:', e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
