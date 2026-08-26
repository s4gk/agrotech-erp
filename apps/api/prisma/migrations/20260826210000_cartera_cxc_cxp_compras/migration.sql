-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'PARTIAL', 'PAID', 'VOID');

-- CreateEnum
CREATE TYPE "PaymentDirection" AS ENUM ('INBOUND', 'OUTBOUND');

-- CreateEnum
CREATE TYPE "PaymentMethodKind" AS ENUM ('CASH', 'TRANSFER', 'CHECK', 'CARD', 'OTHER');

-- CreateEnum
CREATE TYPE "PurchaseStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'CANCELLED');

-- AlterTable
ALTER TABLE "counterparties" ADD COLUMN     "credit_limit" DECIMAL(14,2),
ADD COLUMN     "payment_term_days" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "sales" ADD COLUMN     "due_date" DATE,
ADD COLUMN     "paid_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "payment_status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "subtotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
ADD COLUMN     "tax_amount" DECIMAL(14,2) NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "payments" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID,
    "counterparty_id" UUID NOT NULL,
    "direction" "PaymentDirection" NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "unallocated" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "paid_at" DATE NOT NULL,
    "method" "PaymentMethodKind" NOT NULL DEFAULT 'TRANSFER',
    "reference" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "payments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_allocations" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "payment_id" UUID NOT NULL,
    "sale_id" UUID,
    "purchase_id" UUID,
    "amount" DECIMAL(14,2) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "payment_allocations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchases" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID,
    "counterparty_id" UUID,
    "purchase_date" DATE NOT NULL,
    "due_date" DATE,
    "invoice_number" TEXT,
    "subtotal" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "tax_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "paid_amount" DECIMAL(14,2) NOT NULL DEFAULT 0,
    "payment_status" "PaymentStatus" NOT NULL DEFAULT 'PENDING',
    "status" "PurchaseStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "purchases_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "purchase_items" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "purchase_id" UUID NOT NULL,
    "supply_id" UUID,
    "description" TEXT NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'UN',
    "unit_price" DECIMAL(14,2) NOT NULL,
    "total_amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "purchase_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "payments_organization_id_paid_at_idx" ON "payments"("organization_id", "paid_at");

-- CreateIndex
CREATE INDEX "payments_counterparty_id_direction_idx" ON "payments"("counterparty_id", "direction");

-- CreateIndex
CREATE INDEX "payment_allocations_payment_id_idx" ON "payment_allocations"("payment_id");

-- CreateIndex
CREATE INDEX "payment_allocations_sale_id_idx" ON "payment_allocations"("sale_id");

-- CreateIndex
CREATE INDEX "payment_allocations_purchase_id_idx" ON "payment_allocations"("purchase_id");

-- CreateIndex
CREATE INDEX "purchases_organization_id_purchase_date_idx" ON "purchases"("organization_id", "purchase_date");

-- CreateIndex
CREATE INDEX "purchases_organization_id_payment_status_idx" ON "purchases"("organization_id", "payment_status");

-- CreateIndex
CREATE INDEX "purchase_items_purchase_id_idx" ON "purchase_items"("purchase_id");

-- CreateIndex
CREATE INDEX "purchase_items_supply_id_idx" ON "purchase_items"("supply_id");

-- CreateIndex
CREATE INDEX "sales_organization_id_payment_status_idx" ON "sales"("organization_id", "payment_status");

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payments" ADD CONSTRAINT "payments_counterparty_id_fkey" FOREIGN KEY ("counterparty_id") REFERENCES "counterparties"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_payment_id_fkey" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_allocations" ADD CONSTRAINT "payment_allocations_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchases" ADD CONSTRAINT "purchases_counterparty_id_fkey" FOREIGN KEY ("counterparty_id") REFERENCES "counterparties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_purchase_id_fkey" FOREIGN KEY ("purchase_id") REFERENCES "purchases"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "purchase_items" ADD CONSTRAINT "purchase_items_supply_id_fkey" FOREIGN KEY ("supply_id") REFERENCES "supplies"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ─────────────────────────────────────────────────────────────────────────────
-- Invariantes que el schema de Prisma no puede expresar.
-- ─────────────────────────────────────────────────────────────────────────────

-- Un cruce apunta a exactamente un documento: o una venta, o una compra.
ALTER TABLE "payment_allocations"
  ADD CONSTRAINT "payment_allocations_one_document_chk"
  CHECK (("sale_id" IS NOT NULL)::int + ("purchase_id" IS NOT NULL)::int = 1);

-- Montos estrictamente positivos: un abono de 0 o negativo es un error de captura,
-- no un caso de negocio. Las anulaciones se hacen con PaymentStatus.VOID.
ALTER TABLE "payment_allocations"
  ADD CONSTRAINT "payment_allocations_amount_positive_chk" CHECK ("amount" > 0);

ALTER TABLE "payments"
  ADD CONSTRAINT "payments_amount_positive_chk" CHECK ("amount" > 0);

-- El remanente sin cruzar nunca puede exceder el abono ni ser negativo.
ALTER TABLE "payments"
  ADD CONSTRAINT "payments_unallocated_range_chk"
  CHECK ("unallocated" >= 0 AND "unallocated" <= "amount");

-- Lo abonado a un documento no puede ser negativo ni superar su total.
ALTER TABLE "sales"
  ADD CONSTRAINT "sales_paid_amount_range_chk"
  CHECK ("paid_amount" >= 0 AND "paid_amount" <= "total_amount");

ALTER TABLE "purchases"
  ADD CONSTRAINT "purchases_paid_amount_range_chk"
  CHECK ("paid_amount" >= 0 AND "paid_amount" <= "total_amount");

ALTER TABLE "purchases"
  ADD CONSTRAINT "purchases_total_non_negative_chk" CHECK ("total_amount" >= 0);

-- Plazo de pago no negativo.
ALTER TABLE "counterparties"
  ADD CONSTRAINT "counterparties_payment_term_days_chk" CHECK ("payment_term_days" >= 0);

-- ─────────────────────────────────────────────────────────────────────────────
-- Backfill de las ventas preexistentes.
--
-- Antes de esta migración el sistema no tenía noción de deuda: TODA venta creaba
-- de inmediato su movimiento financiero de ingreso, es decir, se trataba como
-- cobrada. Dejarlas en PENDING inventaría una cartera que nunca existió y
-- ensuciaría el reporte de edades desde el primer día. Se marcan como saldadas.
-- ─────────────────────────────────────────────────────────────────────────────
UPDATE "sales"
   SET "subtotal"       = "total_amount",
       "paid_amount"    = "total_amount",
       "payment_status" = 'PAID';
