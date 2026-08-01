-- ─────────────────────────────────────────────────────────────────────────────
-- Reconciliación del drift de la FASE 4
--
-- Estas 6 tablas existen en producción con datos, pero NINGUNA migración las
-- creaba: se aplicaron a mano con `migrate diff` + psql para esquivar el drift
-- de Prisma. Consecuencia: `prisma migrate deploy` sobre una BD limpia moría en
-- 20260601140000_hardening_audit con `relation "partners" does not exist`, así
-- que el esquema no se podía reconstruir desde cero (ni CI, ni entorno nuevo,
-- ni recuperación de desastre por otra vía que no fuera el pg_dump).
--
-- Va fechada ANTES de hardening_audit a propósito, para que en una BD limpia
-- las tablas existan cuando esa migración les añada los CHECK.
--
-- Todo es idempotente (IF NOT EXISTS / DO … EXCEPTION duplicate_object): en la
-- producción actual esta migración se registra y no cambia absolutamente nada.
-- El DDL se extrajo con pg_dump --schema-only de la BD de producción, así que
-- es fiel byte a byte a lo que hay hoy.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Columnas sueltas añadidas a mano ────────────────────────────────────────
-- Mismo origen que las tablas de abajo: se aplicaron con psql sin migración.
-- Geo (FASE 4: GeoJSON en JS porque PostGIS no estaba disponible) y MFA.
ALTER TABLE "users"    ADD COLUMN IF NOT EXISTS "mfa_enabled"  BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users"    ADD COLUMN IF NOT EXISTS "mfa_secret"   TEXT;
ALTER TABLE "farms"    ADD COLUMN IF NOT EXISTS "latitude"     DECIMAL(10,7);
ALTER TABLE "farms"    ADD COLUMN IF NOT EXISTS "longitude"    DECIMAL(10,7);
ALTER TABLE "paddocks" ADD COLUMN IF NOT EXISTS "area_ha"      DECIMAL(10,4);
ALTER TABLE "paddocks" ADD COLUMN IF NOT EXISTS "centroid_lat" DECIMAL(10,7);
ALTER TABLE "paddocks" ADD COLUMN IF NOT EXISTS "centroid_lng" DECIMAL(10,7);
ALTER TABLE "paddocks" ADD COLUMN IF NOT EXISTS "geometry"     JSONB;

-- ── Socios y reparto de utilidades ──────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "partners" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "tax_id" TEXT,
    "email" TEXT,
    "phone" TEXT,
    "share_percent" DECIMAL(7,4) NOT NULL DEFAULT 0,
    "role" TEXT,
    "joined_at" DATE,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);
-- El CHECK partners_share_pct_chk lo añade 20260601140000_hardening_audit.

CREATE TABLE IF NOT EXISTS "profit_distributions" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "period_label" TEXT NOT NULL,
    "period_from" DATE NOT NULL,
    "period_to" DATE NOT NULL,
    "total_profit" DECIMAL(14,2) NOT NULL,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "profit_distributions_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "profit_distribution_shares" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "distribution_id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "partner_name" TEXT NOT NULL,
    "share_percent" DECIMAL(7,4) NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    CONSTRAINT "profit_distribution_shares_pkey" PRIMARY KEY ("id")
);

-- ── Snapshots de KPI por finca (BI) ─────────────────────────────────────────
CREATE TABLE IF NOT EXISTS "farm_kpi_snapshots" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "snapshot_date" DATE NOT NULL,
    "total_animals" INTEGER NOT NULL DEFAULT 0,
    "females" INTEGER NOT NULL DEFAULT 0,
    "males" INTEGER NOT NULL DEFAULT 0,
    "pregnant" INTEGER NOT NULL DEFAULT 0,
    "lactating" INTEGER NOT NULL DEFAULT 0,
    "calves_ytd" INTEGER NOT NULL DEFAULT 0,
    "births_last_12m" INTEGER NOT NULL DEFAULT 0,
    "avg_daily_gain_kg" DECIMAL(6,4),
    "total_weight_kg" DECIMAL(14,2),
    "avg_calving_interval" DECIMAL(8,2),
    "income_ytd" DECIMAL(14,2),
    "expense_ytd" DECIMAL(14,2),
    "net_ytd" DECIMAL(14,2),
    "milk_sales_ytd" DECIMAL(14,2),
    "data" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "farm_kpi_snapshots_pkey" PRIMARY KEY ("id")
);

-- ── Nutrición: ingredientes de ración ───────────────────────────────────────
CREATE TABLE IF NOT EXISTS "feed_ingredients" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID,
    "name" TEXT NOT NULL,
    "dry_matter_pct" DECIMAL(6,2) NOT NULL DEFAULT 100,
    "tdn_pct" DECIMAL(6,2) NOT NULL,
    "crude_protein_pct" DECIMAL(6,2) NOT NULL,
    "calcium_pct" DECIMAL(6,3),
    "phosphorus_pct" DECIMAL(6,3),
    "cost_per_kg" DECIMAL(14,2) NOT NULL,
    "max_inclusion_pct" DECIMAL(6,2),
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "feed_ingredients_pkey" PRIMARY KEY ("id")
);

-- ── Bitácora de mensajería (WhatsApp/SMS) ───────────────────────────────────
CREATE TABLE IF NOT EXISTS "message_logs" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "channel" TEXT NOT NULL,
    "to_phone" TEXT NOT NULL,
    "body" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'STUB',
    "provider_sid" TEXT,
    "error" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "message_logs_pkey" PRIMARY KEY ("id")
);

-- ── Índices ─────────────────────────────────────────────────────────────────
CREATE UNIQUE INDEX IF NOT EXISTS "farm_kpi_snapshots_farm_id_snapshot_date_key"
  ON "farm_kpi_snapshots" ("farm_id", "snapshot_date");
CREATE INDEX IF NOT EXISTS "farm_kpi_snapshots_organization_id_snapshot_date_idx"
  ON "farm_kpi_snapshots" ("organization_id", "snapshot_date");
CREATE INDEX IF NOT EXISTS "feed_ingredients_organization_id_idx"
  ON "feed_ingredients" ("organization_id");
CREATE INDEX IF NOT EXISTS "message_logs_organization_id_idx"
  ON "message_logs" ("organization_id");
CREATE INDEX IF NOT EXISTS "partners_organization_id_is_active_idx"
  ON "partners" ("organization_id", "is_active");
CREATE INDEX IF NOT EXISTS "profit_distribution_shares_distribution_id_idx"
  ON "profit_distribution_shares" ("distribution_id");
CREATE INDEX IF NOT EXISTS "profit_distribution_shares_partner_id_idx"
  ON "profit_distribution_shares" ("partner_id");
CREATE INDEX IF NOT EXISTS "profit_distributions_organization_id_period_from_idx"
  ON "profit_distributions" ("organization_id", "period_from");

-- ── Claves foráneas ─────────────────────────────────────────────────────────
DO $$ BEGIN
  ALTER TABLE "farm_kpi_snapshots" ADD CONSTRAINT "farm_kpi_snapshots_farm_id_fkey"
    FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- feed_ingredients_farm_id_fkey NO va aquí: la añade 20260602141500_farm_id_foreign_keys
-- junto con las otras 10. Duplicarla rompía el replay con 42710 (already exists).

DO $$ BEGIN
  ALTER TABLE "profit_distribution_shares" ADD CONSTRAINT "profit_distribution_shares_distribution_id_fkey"
    FOREIGN KEY ("distribution_id") REFERENCES "profit_distributions"("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE "profit_distribution_shares" ADD CONSTRAINT "profit_distribution_shares_partner_id_fkey"
    FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON UPDATE CASCADE ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
