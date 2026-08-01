-- CreateEnum
CREATE TYPE "EventSource" AS ENUM ('WEB', 'MOBILE', 'SENSOR', 'IMPORT', 'SYSTEM');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "AnimalEventType" ADD VALUE 'ACQUISITION';
ALTER TYPE "AnimalEventType" ADD VALUE 'DISEASE';
ALTER TYPE "AnimalEventType" ADD VALUE 'BATCH_CHANGE';
ALTER TYPE "AnimalEventType" ADD VALUE 'EVENT_CORRECTED';

-- AlterTable
ALTER TABLE "animal_events" ADD COLUMN     "aggregate_type" TEXT NOT NULL DEFAULT 'ANIMAL',
ADD COLUMN     "causation_id" UUID,
ADD COLUMN     "correlation_id" UUID,
ADD COLUMN     "device_id" TEXT,
ADD COLUMN     "global_position" BIGSERIAL NOT NULL,
ADD COLUMN     "hash" TEXT,
ADD COLUMN     "idempotency_key" TEXT,
ADD COLUMN     "ip_address" TEXT,
ADD COLUMN     "prev_hash" TEXT,
ADD COLUMN     "schema_version" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "sequence" INTEGER,
ADD COLUMN     "source" "EventSource" NOT NULL DEFAULT 'WEB';

-- CreateTable
CREATE TABLE "animal_snapshots" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "animal_id" UUID NOT NULL,
    "sequence" INTEGER NOT NULL,
    "state" JSONB NOT NULL,
    "reducer_version" INTEGER NOT NULL DEFAULT 1,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "animal_snapshots_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "animal_snapshots_animal_id_sequence_idx" ON "animal_snapshots"("animal_id", "sequence" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "animal_snapshots_animal_id_sequence_key" ON "animal_snapshots"("animal_id", "sequence");

-- CreateIndex
CREATE INDEX "animal_events_global_position_idx" ON "animal_events"("global_position");

-- CreateIndex
CREATE INDEX "animal_events_correlation_id_idx" ON "animal_events"("correlation_id");

-- CreateIndex
CREATE UNIQUE INDEX "animal_events_animal_id_sequence_key" ON "animal_events"("animal_id", "sequence");

-- CreateIndex
CREATE UNIQUE INDEX "animal_events_organization_id_idempotency_key_key" ON "animal_events"("organization_id", "idempotency_key");


-- ─── Backfill: sequence por animal (orden por fecha real, luego registro) ───
WITH ordered AS (
  SELECT id, row_number() OVER (PARTITION BY animal_id ORDER BY event_date, created_at, id) AS rn
  FROM animal_events
)
UPDATE animal_events e SET sequence = o.rn FROM ordered o WHERE e.id = o.id;

-- ─── Backfill: cadena de hash por animal (tamper-evidence) ───
DO $$
DECLARE a RECORD; ev RECORD; prev TEXT; h TEXT;
BEGIN
  FOR a IN SELECT DISTINCT animal_id FROM animal_events LOOP
    prev := NULL;
    FOR ev IN SELECT id, event_type, event_date, data FROM animal_events
              WHERE animal_id = a.animal_id ORDER BY sequence LOOP
      h := encode(digest(coalesce(prev,'') || ev.id::text || ev.event_type::text
             || ev.event_date::text || ev.data::text, 'sha256'), 'hex');
      UPDATE animal_events SET prev_hash = prev, hash = h WHERE id = ev.id;
      prev := h;
    END LOOP;
  END LOOP;
END $$;

-- ─── Trigger: asigna sequence + cadena de hash a TODO inserto futuro ───
-- (cubre los 7 módulos sin reescribirlos: cualquier INSERT queda event-sourced)
CREATE OR REPLACE FUNCTION animal_events_assign_seq_hash() RETURNS trigger AS $fn$
DECLARE last_seq INT; last_hash TEXT;
BEGIN
  IF NEW.sequence IS NULL THEN
    SELECT sequence, hash INTO last_seq, last_hash
      FROM animal_events WHERE animal_id = NEW.animal_id ORDER BY sequence DESC LIMIT 1;
    NEW.sequence := COALESCE(last_seq, 0) + 1;
    IF NEW.prev_hash IS NULL THEN NEW.prev_hash := last_hash; END IF;
  END IF;
  IF NEW.hash IS NULL THEN
    NEW.hash := encode(digest(coalesce(NEW.prev_hash,'') || NEW.id::text || NEW.event_type::text
                  || NEW.event_date::text || NEW.data::text, 'sha256'), 'hex');
  END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_animal_events_seq_hash ON animal_events;
CREATE TRIGGER trg_animal_events_seq_hash BEFORE INSERT ON animal_events
  FOR EACH ROW EXECUTE FUNCTION animal_events_assign_seq_hash();
