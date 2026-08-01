-- AlterEnum: nuevos tipos de evento de animal usados por producción lechera
ALTER TYPE "AnimalEventType" ADD VALUE IF NOT EXISTS 'MILK_YIELD';
ALTER TYPE "AnimalEventType" ADD VALUE IF NOT EXISTS 'CALVING_LACTATION';

-- CreateEnum
CREATE TYPE "MilkingShift" AS ENUM ('AM', 'PM', 'THIRD');

-- CreateEnum
CREATE TYPE "MilkingMethod" AS ENUM ('MANUAL', 'MACHINE', 'ROBOT');

-- CreateEnum
CREATE TYPE "MilkingSessionStatus" AS ENUM ('OPEN', 'CLOSED', 'VOID');

-- CreateEnum
CREATE TYPE "LactationStatus" AS ENUM ('LACTATING', 'DRY', 'CLOSED');

-- CreateEnum
CREATE TYPE "MilkDiscardReason" AS ENUM ('ANTIBIOTIC', 'MASTITIS', 'COLOSTRUM', 'HIGH_SCC', 'OTHER');

-- CreateEnum
CREATE TYPE "BatchType" AS ENUM ('FATTENING', 'REPRODUCTIVE', 'MILKING', 'SANITARY', 'QUARANTINE');

-- CreateEnum
CREATE TYPE "BatchStatus" AS ENUM ('ACTIVE', 'CLOSED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "BatchMoveReason" AS ENUM ('INTAKE', 'TRANSFER', 'SPLIT', 'MERGE', 'RETURN', 'SALE', 'DEATH', 'RELEASE');

-- CreateEnum
CREATE TYPE "BatchEventType" AS ENUM ('CREATED', 'INTAKE', 'TRANSFER_IN', 'TRANSFER_OUT', 'WEIGHING', 'VACCINATION', 'TREATMENT', 'STATUS_CHANGE', 'PADDOCK_CHANGE', 'SPLIT', 'MERGE', 'CLOSED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "NotificationType" ADD VALUE 'MILK_DROP';
ALTER TYPE "NotificationType" ADD VALUE 'HIGH_SCC';
ALTER TYPE "NotificationType" ADD VALUE 'TANK_TEMP_ALERT';
ALTER TYPE "NotificationType" ADD VALUE 'DRY_OFF_DUE';
ALTER TYPE "NotificationType" ADD VALUE 'LACTATION_PEAK';
ALTER TYPE "NotificationType" ADD VALUE 'QUALITY_PENALTY';
ALTER TYPE "NotificationType" ADD VALUE 'QUARANTINE_RELEASE_DUE';
ALTER TYPE "NotificationType" ADD VALUE 'BATCH_TARGET_REACHED';
ALTER TYPE "NotificationType" ADD VALUE 'BATCH_WITHHOLD_ACTIVE';
ALTER TYPE "NotificationType" ADD VALUE 'REPRO_WINDOW_CLOSING';

-- CreateTable
CREATE TABLE "milking_sessions" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "session_date" DATE NOT NULL,
    "shift" "MilkingShift" NOT NULL,
    "started_at" TIMESTAMP(3),
    "ended_at" TIMESTAMP(3),
    "milker_id" UUID,
    "method" "MilkingMethod" NOT NULL DEFAULT 'MACHINE',
    "cows_milked" INTEGER,
    "total_liters" DECIMAL(10,2),
    "notes" TEXT,
    "status" "MilkingSessionStatus" NOT NULL DEFAULT 'OPEN',
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "milking_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milk_yield_records" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "animal_id" UUID NOT NULL,
    "lactation_id" UUID,
    "milker_id" UUID,
    "liters" DECIMAL(8,2) NOT NULL,
    "dim" INTEGER,
    "conductivity" DECIMAL(6,2),
    "temperature_c" DECIMAL(4,1),
    "flagged" BOOLEAN NOT NULL DEFAULT false,
    "discard_reason" "MilkDiscardReason",
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "milk_yield_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lactations" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "animal_id" UUID NOT NULL,
    "lactation_number" INTEGER NOT NULL,
    "calving_date" DATE NOT NULL,
    "calving_event_id" UUID,
    "dry_off_date" DATE,
    "status" "LactationStatus" NOT NULL DEFAULT 'LACTATING',
    "peak_liters" DECIMAL(8,2),
    "peak_dim" INTEGER,
    "total_liters" DECIMAL(10,2),
    "days_in_milk" INTEGER,
    "persistency_pct" DECIMAL(5,2),
    "proj_305_liters" DECIMAL(10,2),
    "wood_a" DECIMAL(10,4),
    "wood_b" DECIMAL(10,6),
    "wood_c" DECIMAL(10,6),
    "wood_r2" DECIMAL(5,4),
    "metrics_updated_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "lactations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milk_tanks" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "capacity_liters" DECIMAL(10,2),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "milk_tanks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "bulk_tank_readings" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "tank_id" UUID,
    "reading_at" TIMESTAMP(3) NOT NULL,
    "shift" "MilkingShift",
    "volume_liters" DECIMAL(10,2) NOT NULL,
    "temperature_c" DECIMAL(4,1),
    "fat_pct" DECIMAL(4,2),
    "protein_pct" DECIMAL(4,2),
    "scc_thousands" INTEGER,
    "cbt_thousands" INTEGER,
    "lactose_pct" DECIMAL(4,2),
    "total_solids_pct" DECIMAL(4,2),
    "freezing_point" DECIMAL(6,4),
    "source" TEXT,
    "notes" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "bulk_tank_readings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milk_quality_tests" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "animal_id" UUID NOT NULL,
    "lactation_id" UUID,
    "sample_date" DATE NOT NULL,
    "fat_pct" DECIMAL(4,2),
    "protein_pct" DECIMAL(4,2),
    "scc_thousands" INTEGER,
    "lactose_pct" DECIMAL(4,2),
    "urea_mg_dl" DECIMAL(6,2),
    "fpcm" DECIMAL(8,2),
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "milk_quality_tests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milk_daily_by_animal" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "animal_id" UUID NOT NULL,
    "lactation_id" UUID,
    "day" DATE NOT NULL,
    "total_liters" DECIMAL(8,2) NOT NULL,
    "sessions_count" INTEGER NOT NULL,
    "dim" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "milk_daily_by_animal_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "milk_daily_by_farm" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "day" DATE NOT NULL,
    "total_liters" DECIMAL(12,2) NOT NULL,
    "cows_milked" INTEGER NOT NULL,
    "cows_dry" INTEGER NOT NULL,
    "avg_per_cow" DECIMAL(8,2) NOT NULL,
    "tank_liters" DECIMAL(12,2),
    "fat_pct" DECIMAL(4,2),
    "protein_pct" DECIMAL(4,2),
    "scc_thousands" INTEGER,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "milk_daily_by_farm_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "animal_batches" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT,
    "batch_type" "BatchType" NOT NULL,
    "status" "BatchStatus" NOT NULL DEFAULT 'ACTIVE',
    "paddock_id" UUID,
    "target_weight_kg" DECIMAL(8,2),
    "target_date" DATE,
    "sire_id" UUID,
    "service_start" DATE,
    "service_end" DATE,
    "min_quarantine_days" INTEGER,
    "release_date" DATE,
    "protocol" TEXT,
    "params" JSONB,
    "head_count" INTEGER NOT NULL DEFAULT 0,
    "avg_weight_kg" DECIMAL(8,2),
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "animal_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batch_memberships" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "animal_id" UUID NOT NULL,
    "joined_at" TIMESTAMP(3) NOT NULL,
    "left_at" TIMESTAMP(3),
    "join_reason" "BatchMoveReason",
    "leave_reason" "BatchMoveReason",
    "from_batch_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "batch_events" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "batch_id" UUID NOT NULL,
    "event_type" "BatchEventType" NOT NULL,
    "event_date" TIMESTAMP(3) NOT NULL,
    "affected_count" INTEGER NOT NULL,
    "data" JSONB NOT NULL,
    "notes" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "batch_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "milking_sessions_organization_id_session_date_idx" ON "milking_sessions"("organization_id", "session_date");

-- CreateIndex
CREATE INDEX "milking_sessions_farm_id_session_date_idx" ON "milking_sessions"("farm_id", "session_date");

-- CreateIndex
CREATE INDEX "milking_sessions_milker_id_session_date_idx" ON "milking_sessions"("milker_id", "session_date");

-- CreateIndex
CREATE UNIQUE INDEX "milking_sessions_farm_id_session_date_shift_key" ON "milking_sessions"("farm_id", "session_date", "shift");

-- CreateIndex
CREATE INDEX "milk_yield_records_organization_id_animal_id_idx" ON "milk_yield_records"("organization_id", "animal_id");

-- CreateIndex
CREATE INDEX "milk_yield_records_animal_id_session_id_idx" ON "milk_yield_records"("animal_id", "session_id");

-- CreateIndex
CREATE INDEX "milk_yield_records_lactation_id_idx" ON "milk_yield_records"("lactation_id");

-- CreateIndex
CREATE INDEX "milk_yield_records_milker_id_idx" ON "milk_yield_records"("milker_id");

-- CreateIndex
CREATE INDEX "lactations_organization_id_status_idx" ON "lactations"("organization_id", "status");

-- CreateIndex
CREATE INDEX "lactations_animal_id_calving_date_idx" ON "lactations"("animal_id", "calving_date");

-- CreateIndex
CREATE UNIQUE INDEX "lactations_animal_id_lactation_number_key" ON "lactations"("animal_id", "lactation_number");

-- CreateIndex
CREATE INDEX "milk_tanks_organization_id_farm_id_idx" ON "milk_tanks"("organization_id", "farm_id");

-- CreateIndex
CREATE INDEX "bulk_tank_readings_organization_id_farm_id_reading_at_idx" ON "bulk_tank_readings"("organization_id", "farm_id", "reading_at");

-- CreateIndex
CREATE INDEX "bulk_tank_readings_tank_id_reading_at_idx" ON "bulk_tank_readings"("tank_id", "reading_at");

-- CreateIndex
CREATE INDEX "milk_quality_tests_organization_id_animal_id_sample_date_idx" ON "milk_quality_tests"("organization_id", "animal_id", "sample_date");

-- CreateIndex
CREATE INDEX "milk_quality_tests_lactation_id_idx" ON "milk_quality_tests"("lactation_id");

-- CreateIndex
CREATE INDEX "milk_daily_by_animal_organization_id_farm_id_day_idx" ON "milk_daily_by_animal"("organization_id", "farm_id", "day");

-- CreateIndex
CREATE INDEX "milk_daily_by_animal_lactation_id_day_idx" ON "milk_daily_by_animal"("lactation_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "milk_daily_by_animal_animal_id_day_key" ON "milk_daily_by_animal"("animal_id", "day");

-- CreateIndex
CREATE INDEX "milk_daily_by_farm_organization_id_day_idx" ON "milk_daily_by_farm"("organization_id", "day");

-- CreateIndex
CREATE UNIQUE INDEX "milk_daily_by_farm_farm_id_day_key" ON "milk_daily_by_farm"("farm_id", "day");

-- CreateIndex
CREATE INDEX "animal_batches_organization_id_batch_type_status_idx" ON "animal_batches"("organization_id", "batch_type", "status");

-- CreateIndex
CREATE INDEX "animal_batches_farm_id_status_idx" ON "animal_batches"("farm_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "animal_batches_organization_id_code_key" ON "animal_batches"("organization_id", "code");

-- CreateIndex
CREATE INDEX "batch_memberships_batch_id_left_at_idx" ON "batch_memberships"("batch_id", "left_at");

-- CreateIndex
CREATE INDEX "batch_memberships_animal_id_left_at_idx" ON "batch_memberships"("animal_id", "left_at");

-- CreateIndex
CREATE INDEX "batch_memberships_organization_id_animal_id_idx" ON "batch_memberships"("organization_id", "animal_id");

-- CreateIndex
CREATE INDEX "batch_events_batch_id_event_date_idx" ON "batch_events"("batch_id", "event_date");

-- CreateIndex
CREATE INDEX "batch_events_organization_id_event_type_idx" ON "batch_events"("organization_id", "event_type");

-- AddForeignKey
ALTER TABLE "milking_sessions" ADD CONSTRAINT "milking_sessions_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milking_sessions" ADD CONSTRAINT "milking_sessions_milker_id_fkey" FOREIGN KEY ("milker_id") REFERENCES "workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milk_yield_records" ADD CONSTRAINT "milk_yield_records_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "milking_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milk_yield_records" ADD CONSTRAINT "milk_yield_records_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milk_yield_records" ADD CONSTRAINT "milk_yield_records_lactation_id_fkey" FOREIGN KEY ("lactation_id") REFERENCES "lactations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milk_yield_records" ADD CONSTRAINT "milk_yield_records_milker_id_fkey" FOREIGN KEY ("milker_id") REFERENCES "workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lactations" ADD CONSTRAINT "lactations_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milk_tanks" ADD CONSTRAINT "milk_tanks_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bulk_tank_readings" ADD CONSTRAINT "bulk_tank_readings_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "bulk_tank_readings" ADD CONSTRAINT "bulk_tank_readings_tank_id_fkey" FOREIGN KEY ("tank_id") REFERENCES "milk_tanks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milk_quality_tests" ADD CONSTRAINT "milk_quality_tests_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "milk_quality_tests" ADD CONSTRAINT "milk_quality_tests_lactation_id_fkey" FOREIGN KEY ("lactation_id") REFERENCES "lactations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animal_batches" ADD CONSTRAINT "animal_batches_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animal_batches" ADD CONSTRAINT "animal_batches_paddock_id_fkey" FOREIGN KEY ("paddock_id") REFERENCES "paddocks"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animal_batches" ADD CONSTRAINT "animal_batches_sire_id_fkey" FOREIGN KEY ("sire_id") REFERENCES "animals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_memberships" ADD CONSTRAINT "batch_memberships_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "animal_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_memberships" ADD CONSTRAINT "batch_memberships_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "batch_events" ADD CONSTRAINT "batch_events_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "animal_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

