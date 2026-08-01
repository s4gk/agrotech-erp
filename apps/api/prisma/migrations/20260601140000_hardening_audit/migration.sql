-- Auditoría 2026-06-01: endurecimiento de integridad, concurrencia y dominio.
-- Idempotente (IF NOT EXISTS / DO blocks) para poder re-aplicarse sin error.

-- 1) Persistencia de leche: columna separada para el índice de Wood (S). NO es un
--    porcentaje y desbordaba persistency_pct Decimal(5,2) en cada recálculo.
ALTER TABLE lactations ADD COLUMN IF NOT EXISTS wood_persistency_index numeric(8, 4);

-- 2) Advisory lock por animal en el trigger de event-sourcing: serializa appends
--    concurrentes del MISMO animal (antes dos inserts simultáneos compartían
--    last_seq/last_hash -> colisión P2002 y riesgo de bifurcar la cadena de hash).
CREATE OR REPLACE FUNCTION animal_events_assign_seq_hash() RETURNS trigger AS $fn$
DECLARE last_seq INT; last_hash TEXT;
BEGIN
  IF NEW.sequence IS NULL THEN
    PERFORM pg_advisory_xact_lock(hashtext(NEW.animal_id::text));
    SELECT sequence, hash INTO last_seq, last_hash
      FROM animal_events WHERE animal_id = NEW.animal_id ORDER BY sequence DESC LIMIT 1;
    NEW.sequence := COALESCE(last_seq, 0) + 1;
    IF NEW.prev_hash IS NULL THEN NEW.prev_hash := last_hash; END IF;
  END IF;
  IF NEW.hash IS NULL THEN
    NEW.hash := encode(digest(coalesce(NEW.prev_hash, '') || NEW.id::text || NEW.event_type::text
                  || NEW.event_date::text || NEW.data::text, 'sha256'), 'hex');
  END IF;
  RETURN NEW;
END $fn$ LANGUAGE plpgsql;

-- 3) Unicidad de chapeta oficial (SINIGÁN) por organización. Parcial: ignora NULL.
CREATE UNIQUE INDEX IF NOT EXISTS animals_org_official_tag_unique
  ON animals (organization_id, official_tag) WHERE official_tag IS NOT NULL;

-- 4) Unicidad de documento de trabajador por organización (parcial).
CREATE UNIQUE INDEX IF NOT EXISTS workers_org_document_unique
  ON workers (organization_id, document_number) WHERE document_number IS NOT NULL;

-- 5) FK de lecturas RFID -> animal (SET NULL al borrar el animal). Cierra el hueco
--    de huérfanos silenciosos en el camino caliente de escaneo.
DO $$ BEGIN
  ALTER TABLE rfid_read_events
    ADD CONSTRAINT rfid_read_events_animal_fk
    FOREIGN KEY (animal_id) REFERENCES animals(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 6) CHECKs de dominio (rangos imposibles que antes entraban sin error).
DO $$ BEGIN
  ALTER TABLE rfid_tags ADD CONSTRAINT rfid_tags_battery_pct_chk
    CHECK (battery_pct IS NULL OR battery_pct BETWEEN 0 AND 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE partners ADD CONSTRAINT partners_share_pct_chk
    CHECK (share_percent BETWEEN 0 AND 100);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE supplies ADD CONSTRAINT supplies_current_stock_chk
    CHECK (current_stock >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
