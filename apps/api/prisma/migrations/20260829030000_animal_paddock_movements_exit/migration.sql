-- Traslados entre potreros, potrero actual del animal y motivo de salida.
--
-- ADITIVA A PROPÓSITO: mientras esta migración se aplica, el API que está
-- sirviendo es el binario ANTERIOR y va a seguir hablando con el esquema nuevo
-- hasta el despliegue. Por eso aquí solo hay columnas anulables, una tabla que
-- nace vacía, índices y claves foráneas. Ni un DROP, ni un RENAME, ni un
-- NOT NULL sobre una tabla con filas.
--
-- animals.paddock_id guarda dónde está el animal HOY; animal_movements guarda
-- cómo llegó ahí. paddock_occupations.head_count/batch_label se quedan como
-- respaldo histórico: son los únicos datos de los potreros anteriores a esto.

-- CreateEnum
CREATE TYPE "AnimalExitReason" AS ENUM ('SALE', 'DEATH', 'THEFT', 'CULL');

-- AlterTable
ALTER TABLE "animals" ADD COLUMN     "exit_date" TIMESTAMP(3),
ADD COLUMN     "exit_notes" TEXT,
ADD COLUMN     "exit_reason" "AnimalExitReason",
ADD COLUMN     "paddock_id" UUID;

-- CreateTable
CREATE TABLE "animal_movements" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "animal_id" UUID NOT NULL,
    "from_paddock_id" UUID,
    "to_paddock_id" UUID,
    "moved_at" TIMESTAMP(3) NOT NULL,
    "reason" TEXT,
    "notes" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "animal_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "animal_movements_animal_id_moved_at_idx" ON "animal_movements"("animal_id", "moved_at");

-- CreateIndex
CREATE INDEX "animal_movements_organization_id_moved_at_idx" ON "animal_movements"("organization_id", "moved_at");

-- CreateIndex
CREATE INDEX "animal_movements_to_paddock_id_idx" ON "animal_movements"("to_paddock_id");

-- CreateIndex
CREATE INDEX "animal_movements_from_paddock_id_idx" ON "animal_movements"("from_paddock_id");

-- CreateIndex
CREATE INDEX "animals_paddock_id_idx" ON "animals"("paddock_id");

-- AddForeignKey
ALTER TABLE "animals" ADD CONSTRAINT "animals_paddock_id_fkey" FOREIGN KEY ("paddock_id") REFERENCES "paddocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animal_movements" ADD CONSTRAINT "animal_movements_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animal_movements" ADD CONSTRAINT "animal_movements_from_paddock_id_fkey" FOREIGN KEY ("from_paddock_id") REFERENCES "paddocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animal_movements" ADD CONSTRAINT "animal_movements_to_paddock_id_fkey" FOREIGN KEY ("to_paddock_id") REFERENCES "paddocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

