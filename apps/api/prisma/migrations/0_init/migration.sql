-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- CreateExtension
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";

-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'VETERINARIAN', 'FOREMAN', 'WORKER', 'ACCOUNTANT', 'READ_ONLY');

-- CreateEnum
CREATE TYPE "FarmType" AS ENUM ('DUAL_PURPOSE', 'BEEF', 'DAIRY');

-- CreateEnum
CREATE TYPE "AnimalSex" AS ENUM ('MALE', 'FEMALE');

-- CreateEnum
CREATE TYPE "FemaleAnimalStatus" AS ENUM ('TERNERA', 'NOVILLA_LEVANTE', 'NOVILLA_VIENTRE', 'VACIA', 'SERVIDA', 'PRENADA_CONFIRMADA', 'GESTANTE_AVANZADA', 'RECIEN_PARIDA', 'LACTANTE', 'HORRA_SECA', 'REPETIDORA', 'DESCARTE');

-- CreateEnum
CREATE TYPE "MaleAnimalStatus" AS ENUM ('TERNERO', 'MAUTE', 'NOVILLO_CEBA', 'TORO_REPRODUCTOR', 'DESCARTE');

-- CreateEnum
CREATE TYPE "AnimalEventType" AS ENUM ('WEIGHT', 'VACCINATION', 'TREATMENT', 'HEAT', 'INSEMINATION', 'NATURAL_MATING', 'PREGNANCY_DIAGNOSIS', 'BIRTH', 'DRYING', 'TRANSFER', 'SALE', 'DEATH', 'NOTE');

-- CreateEnum
CREATE TYPE "NotificationType" AS ENUM ('VACCINE_DUE', 'WITHHOLD_ENDING', 'WITHHOLD_ACTIVE', 'PREGNANCY_DIAGNOSIS_DUE', 'BIRTH_EXPECTED', 'HEAT_EXPECTED', 'DRYING_DUE', 'TREATMENT_FOLLOW_UP', 'LOW_STOCK', 'EXPIRING_SUPPLY', 'PADDOCK_OVERGRAZING', 'PADDOCK_REST_READY', 'TASK_OVERDUE', 'SYSTEM');

-- CreateEnum
CREATE TYPE "NotificationSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "PaddockStatus" AS ENUM ('AVAILABLE', 'OCCUPIED', 'RESTING', 'CLOSED');

-- CreateEnum
CREATE TYPE "SupplyCategory" AS ENUM ('MEDICATION', 'FEED', 'MINERAL_SALT', 'FERTILIZER', 'SEED', 'CONSUMABLE', 'OTHER');

-- CreateEnum
CREATE TYPE "SupplyTransactionType" AS ENUM ('IN', 'OUT');

-- CreateEnum
CREATE TYPE "WorkLogKind" AS ENUM ('REGULAR', 'OVERTIME', 'HOLIDAY');

-- CreateEnum
CREATE TYPE "TaskStatus" AS ENUM ('PENDING', 'IN_PROGRESS', 'DONE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "TaskPriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH');

-- CreateEnum
CREATE TYPE "FinancialMovementType" AS ENUM ('INCOME', 'EXPENSE');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "name" TEXT NOT NULL,
    "tax_id" TEXT,
    "country" TEXT NOT NULL DEFAULT 'CO',
    "currency" TEXT NOT NULL DEFAULT 'COP',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_users" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'WORKER',
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "first_name" TEXT NOT NULL,
    "last_name" TEXT NOT NULL,
    "phone" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMP(3) NOT NULL,
    "revoked_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "farms" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "location" TEXT,
    "municipality" TEXT,
    "department" TEXT,
    "hectares" DECIMAL(10,2),
    "farm_type" "FarmType" NOT NULL DEFAULT 'DUAL_PURPOSE',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "farms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "animals" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "official_tag" TEXT,
    "private_tag" TEXT,
    "name" TEXT,
    "breed" TEXT,
    "sex" "AnimalSex" NOT NULL,
    "birth_date" TIMESTAMP(3),
    "color" TEXT,
    "marks" TEXT,
    "brand_mark" TEXT,
    "current_weight_kg" DECIMAL(8,2),
    "daily_weight_gain_kg" DECIMAL(6,4),
    "female_status" "FemaleAnimalStatus",
    "male_status" "MaleAnimalStatus",
    "sire_id" UUID,
    "dam_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "milk_withhold_until" TIMESTAMP(3),
    "meat_withhold_until" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "animals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "animal_events" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "animal_id" UUID NOT NULL,
    "event_type" "AnimalEventType" NOT NULL,
    "event_date" TIMESTAMP(3) NOT NULL,
    "data" JSONB NOT NULL,
    "notes" TEXT,
    "created_by_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "animal_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "animal_photos" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "animal_id" UUID NOT NULL,
    "url" TEXT NOT NULL,
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "animal_photos_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "user_id" UUID,
    "type" "NotificationType" NOT NULL,
    "severity" "NotificationSeverity" NOT NULL DEFAULT 'INFO',
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "link" TEXT,
    "animal_id" UUID,
    "farm_id" UUID,
    "dedupe_key" TEXT,
    "is_read" BOOLEAN NOT NULL DEFAULT false,
    "read_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paddocks" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "hectares" DECIMAL(10,2),
    "main_forage" TEXT,
    "status" "PaddockStatus" NOT NULL DEFAULT 'AVAILABLE',
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "paddocks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "paddock_occupations" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "paddock_id" UUID NOT NULL,
    "start_date" TIMESTAMP(3) NOT NULL,
    "planned_days" INTEGER NOT NULL,
    "actual_end_date" TIMESTAMP(3),
    "head_count" INTEGER,
    "batch_label" TEXT,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "paddock_occupations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplies" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID,
    "name" TEXT NOT NULL,
    "category" "SupplyCategory" NOT NULL DEFAULT 'OTHER',
    "unit" TEXT NOT NULL DEFAULT 'UN',
    "current_stock" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "min_stock" DECIMAL(14,4) NOT NULL DEFAULT 0,
    "unit_price" DECIMAL(14,2),
    "expires_at" TIMESTAMP(3),
    "supplier_lot" TEXT,
    "notes" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "supplies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supply_transactions" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "supply_id" UUID NOT NULL,
    "type" "SupplyTransactionType" NOT NULL,
    "quantity" DECIMAL(14,4) NOT NULL,
    "unit_price" DECIMAL(14,2),
    "reason" TEXT,
    "reference" TEXT,
    "tx_date" TIMESTAMP(3) NOT NULL,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supply_transactions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "workers" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID,
    "full_name" TEXT NOT NULL,
    "document_number" TEXT,
    "role" TEXT,
    "phone" TEXT,
    "base_salary" DECIMAL(14,2),
    "hire_date" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "workers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "work_logs" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "worker_id" UUID NOT NULL,
    "work_date" DATE NOT NULL,
    "hours" DECIMAL(5,2) NOT NULL,
    "kind" "WorkLogKind" NOT NULL DEFAULT 'REGULAR',
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tasks" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "worker_id" UUID,
    "title" TEXT NOT NULL,
    "description" TEXT,
    "due_date" DATE,
    "priority" "TaskPriority" NOT NULL DEFAULT 'MEDIUM',
    "status" "TaskStatus" NOT NULL DEFAULT 'PENDING',
    "completed_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "tasks_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "financial_movements" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID,
    "type" "FinancialMovementType" NOT NULL,
    "category" TEXT NOT NULL,
    "amount" DECIMAL(14,2) NOT NULL,
    "tx_date" DATE NOT NULL,
    "description" TEXT,
    "cost_center" TEXT,
    "reference" TEXT,
    "receipt_url" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "financial_movements_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organization_users_organization_id_user_id_key" ON "organization_users"("organization_id", "user_id");

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_id_idx" ON "refresh_tokens"("user_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_token_hash_idx" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "farms_organization_id_idx" ON "farms"("organization_id");

-- CreateIndex
CREATE INDEX "animals_organization_id_idx" ON "animals"("organization_id");

-- CreateIndex
CREATE INDEX "animals_farm_id_idx" ON "animals"("farm_id");

-- CreateIndex
CREATE INDEX "animals_official_tag_idx" ON "animals"("official_tag");

-- CreateIndex
CREATE INDEX "animals_organization_id_is_active_idx" ON "animals"("organization_id", "is_active");

-- CreateIndex
CREATE INDEX "animal_events_animal_id_idx" ON "animal_events"("animal_id");

-- CreateIndex
CREATE INDEX "animal_events_organization_id_event_type_idx" ON "animal_events"("organization_id", "event_type");

-- CreateIndex
CREATE INDEX "animal_events_animal_id_event_date_idx" ON "animal_events"("animal_id", "event_date");

-- CreateIndex
CREATE INDEX "animal_photos_animal_id_idx" ON "animal_photos"("animal_id");

-- CreateIndex
CREATE INDEX "notifications_organization_id_is_read_created_at_idx" ON "notifications"("organization_id", "is_read", "created_at");

-- CreateIndex
CREATE INDEX "notifications_user_id_is_read_idx" ON "notifications"("user_id", "is_read");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_organization_id_dedupe_key_key" ON "notifications"("organization_id", "dedupe_key");

-- CreateIndex
CREATE INDEX "paddocks_organization_id_idx" ON "paddocks"("organization_id");

-- CreateIndex
CREATE INDEX "paddocks_farm_id_status_idx" ON "paddocks"("farm_id", "status");

-- CreateIndex
CREATE INDEX "paddock_occupations_paddock_id_start_date_idx" ON "paddock_occupations"("paddock_id", "start_date");

-- CreateIndex
CREATE INDEX "paddock_occupations_organization_id_idx" ON "paddock_occupations"("organization_id");

-- CreateIndex
CREATE INDEX "supplies_organization_id_idx" ON "supplies"("organization_id");

-- CreateIndex
CREATE INDEX "supplies_organization_id_category_idx" ON "supplies"("organization_id", "category");

-- CreateIndex
CREATE INDEX "supply_transactions_supply_id_tx_date_idx" ON "supply_transactions"("supply_id", "tx_date");

-- CreateIndex
CREATE INDEX "supply_transactions_organization_id_idx" ON "supply_transactions"("organization_id");

-- CreateIndex
CREATE INDEX "workers_organization_id_idx" ON "workers"("organization_id");

-- CreateIndex
CREATE INDEX "workers_farm_id_is_active_idx" ON "workers"("farm_id", "is_active");

-- CreateIndex
CREATE INDEX "work_logs_organization_id_work_date_idx" ON "work_logs"("organization_id", "work_date");

-- CreateIndex
CREATE UNIQUE INDEX "work_logs_worker_id_work_date_kind_key" ON "work_logs"("worker_id", "work_date", "kind");

-- CreateIndex
CREATE INDEX "tasks_farm_id_status_idx" ON "tasks"("farm_id", "status");

-- CreateIndex
CREATE INDEX "tasks_organization_id_idx" ON "tasks"("organization_id");

-- CreateIndex
CREATE INDEX "tasks_worker_id_idx" ON "tasks"("worker_id");

-- CreateIndex
CREATE INDEX "financial_movements_organization_id_tx_date_idx" ON "financial_movements"("organization_id", "tx_date");

-- CreateIndex
CREATE INDEX "financial_movements_organization_id_type_tx_date_idx" ON "financial_movements"("organization_id", "type", "tx_date");

-- AddForeignKey
ALTER TABLE "organization_users" ADD CONSTRAINT "organization_users_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_users" ADD CONSTRAINT "organization_users_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "farms" ADD CONSTRAINT "farms_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animals" ADD CONSTRAINT "animals_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animals" ADD CONSTRAINT "animals_sire_id_fkey" FOREIGN KEY ("sire_id") REFERENCES "animals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animals" ADD CONSTRAINT "animals_dam_id_fkey" FOREIGN KEY ("dam_id") REFERENCES "animals"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animal_events" ADD CONSTRAINT "animal_events_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "animal_photos" ADD CONSTRAINT "animal_photos_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "paddock_occupations" ADD CONSTRAINT "paddock_occupations_paddock_id_fkey" FOREIGN KEY ("paddock_id") REFERENCES "paddocks"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supply_transactions" ADD CONSTRAINT "supply_transactions_supply_id_fkey" FOREIGN KEY ("supply_id") REFERENCES "supplies"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_logs" ADD CONSTRAINT "work_logs_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tasks" ADD CONSTRAINT "tasks_worker_id_fkey" FOREIGN KEY ("worker_id") REFERENCES "workers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

