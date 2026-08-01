-- CreateEnum
CREATE TYPE "CounterpartyKind" AS ENUM ('CLIENT', 'SUPPLIER', 'BOTH');

-- CreateEnum
CREATE TYPE "SaleType" AS ENUM ('MILK', 'LIVE_CATTLE', 'BREEDING_ANIMAL', 'CARCASS', 'OTHER');

-- CreateEnum
CREATE TYPE "MovementGuideStatus" AS ENUM ('DRAFT', 'ISSUED', 'IN_TRANSIT', 'COMPLETED', 'CANCELLED');

-- CreateTable
CREATE TABLE "counterparties" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "kind" "CounterpartyKind" NOT NULL DEFAULT 'CLIENT',
    "legal_name" TEXT NOT NULL,
    "trade_name" TEXT,
    "tax_id" TEXT,
    "contact_name" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "address" TEXT,
    "city" TEXT,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "counterparties_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sales" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "counterparty_id" UUID,
    "sale_type" "SaleType" NOT NULL,
    "sale_date" DATE NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit" TEXT NOT NULL DEFAULT 'UN',
    "unit_price" DECIMAL(14,2) NOT NULL,
    "total_amount" DECIMAL(14,2) NOT NULL,
    "payment_method" TEXT,
    "invoice_number" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sales_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sale_items" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "sale_id" UUID NOT NULL,
    "animal_id" UUID,
    "description" TEXT NOT NULL,
    "weight_kg" DECIMAL(8,2),
    "unit_price" DECIMAL(14,2) NOT NULL,
    "total_amount" DECIMAL(14,2) NOT NULL,

    CONSTRAINT "sale_items_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "movement_guides" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "guide_number" TEXT NOT NULL,
    "guide_date" DATE NOT NULL,
    "origin_farm_id" UUID NOT NULL,
    "destination_name" TEXT NOT NULL,
    "destination_city" TEXT,
    "destination_tax_id" TEXT,
    "transporter" TEXT,
    "transporter_plate" TEXT,
    "motive" TEXT,
    "animal_ids" UUID[],
    "head_count" INTEGER NOT NULL,
    "status" "MovementGuideStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "movement_guides_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "counterparties_organization_id_kind_idx" ON "counterparties"("organization_id", "kind");

-- CreateIndex
CREATE INDEX "sales_organization_id_sale_date_idx" ON "sales"("organization_id", "sale_date");

-- CreateIndex
CREATE INDEX "sales_organization_id_sale_type_idx" ON "sales"("organization_id", "sale_type");

-- CreateIndex
CREATE INDEX "sale_items_sale_id_idx" ON "sale_items"("sale_id");

-- CreateIndex
CREATE INDEX "sale_items_animal_id_idx" ON "sale_items"("animal_id");

-- CreateIndex
CREATE INDEX "movement_guides_organization_id_guide_date_idx" ON "movement_guides"("organization_id", "guide_date");

-- CreateIndex
CREATE INDEX "movement_guides_origin_farm_id_idx" ON "movement_guides"("origin_farm_id");

-- CreateIndex
CREATE UNIQUE INDEX "movement_guides_organization_id_guide_number_key" ON "movement_guides"("organization_id", "guide_number");

-- AddForeignKey
ALTER TABLE "sales" ADD CONSTRAINT "sales_counterparty_id_fkey" FOREIGN KEY ("counterparty_id") REFERENCES "counterparties"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sale_items" ADD CONSTRAINT "sale_items_sale_id_fkey" FOREIGN KEY ("sale_id") REFERENCES "sales"("id") ON DELETE CASCADE ON UPDATE CASCADE;
