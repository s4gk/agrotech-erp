-- CreateEnum
CREATE TYPE "PeritajeStatus" AS ENUM ('DRAFT', 'COMPLETED', 'SIGNED', 'CANCELLED');

-- CreateTable
CREATE TABLE "peritaje_schemas" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID,
    "name" TEXT NOT NULL,
    "peritaje_type" TEXT NOT NULL,
    "description" TEXT,
    "version" INTEGER NOT NULL DEFAULT 1,
    "sections" JSONB NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "peritaje_schemas_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "peritajes" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID,
    "animal_id" UUID,
    "schema_id" UUID NOT NULL,
    "peritaje_number" TEXT NOT NULL,
    "perito_name" TEXT NOT NULL,
    "perito_tax_id" TEXT,
    "peritaje_date" DATE NOT NULL,
    "responses" JSONB NOT NULL,
    "photos" JSONB NOT NULL DEFAULT '[]',
    "signature" TEXT,
    "status" "PeritajeStatus" NOT NULL DEFAULT 'DRAFT',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "peritajes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "peritaje_schemas_organization_id_peritaje_type_idx" ON "peritaje_schemas"("organization_id", "peritaje_type");

-- CreateIndex
CREATE INDEX "peritajes_organization_id_peritaje_date_idx" ON "peritajes"("organization_id", "peritaje_date");

-- CreateIndex
CREATE INDEX "peritajes_farm_id_idx" ON "peritajes"("farm_id");

-- CreateIndex
CREATE INDEX "peritajes_animal_id_idx" ON "peritajes"("animal_id");

-- CreateIndex
CREATE UNIQUE INDEX "peritajes_organization_id_peritaje_number_key" ON "peritajes"("organization_id", "peritaje_number");

-- AddForeignKey
ALTER TABLE "peritajes" ADD CONSTRAINT "peritajes_schema_id_fkey" FOREIGN KEY ("schema_id") REFERENCES "peritaje_schemas"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
