-- Conteos de inventario con el lector RFID (modo «Inventario» del teléfono).
-- Ver model RfidInventoryCount. Aditivo: tabla nueva, no toca datos.
-- SIN APLICAR: revisar y aplicar con el deploy (prisma migrate deploy).
-- Escrita para poder correrse dos veces sin error (IF NOT EXISTS / DO).

-- CreateTable
CREATE TABLE IF NOT EXISTS "rfid_inventory_counts" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "paddock_id" UUID,
    "batch_id" UUID,
    "expected_count" INTEGER NOT NULL,
    "present_animal_ids" UUID[],
    "missing_animal_ids" UUID[],
    "extra_animal_ids" UUID[],
    "manual_animal_ids" UUID[],
    "unknown_epcs" TEXT[],
    "started_at" TIMESTAMP(3) NOT NULL,
    "finished_at" TIMESTAMP(3) NOT NULL,
    "counted_by_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rfid_inventory_counts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX IF NOT EXISTS "rfid_inventory_counts_organization_id_farm_id_finished_at_idx" ON "rfid_inventory_counts"("organization_id", "farm_id", "finished_at");

-- AddForeignKey
DO $$ BEGIN
  ALTER TABLE "rfid_inventory_counts" ADD CONSTRAINT "rfid_inventory_counts_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "rfid_inventory_counts" ADD CONSTRAINT "rfid_inventory_counts_paddock_id_fkey" FOREIGN KEY ("paddock_id") REFERENCES "paddocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "rfid_inventory_counts" ADD CONSTRAINT "rfid_inventory_counts_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "animal_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
