-- animal_events es append-only: se prohíbe UPDATE y DELETE a nivel de motor.
-- El trigger aplica incluso al owner de la tabla (defensa real); el REVOKE es defensa en profundidad.
CREATE OR REPLACE FUNCTION forbid_animal_event_mutation() RETURNS trigger AS $fn$
BEGIN
  RAISE EXCEPTION 'animal_events es un log inmutable (append-only): % no permitido. Use eventos compensatorios (EVENT_CORRECTED).', TG_OP;
END $fn$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS trg_animal_events_immutable ON animal_events;
CREATE TRIGGER trg_animal_events_immutable
  BEFORE UPDATE OR DELETE ON animal_events
  FOR EACH ROW EXECUTE FUNCTION forbid_animal_event_mutation();

REVOKE UPDATE, DELETE ON animal_events FROM agrotech;
