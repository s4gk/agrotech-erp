-- CreateEnum
CREATE TYPE "RfidTagClass" AS ENUM ('PASSIVE', 'ACTIVE');

-- CreateEnum
CREATE TYPE "RfidTagType" AS ENUM ('EAR_ELECTRONIC', 'EAR_DUAL', 'RUMINAL_BOLUS', 'PERMANENT', 'ACTIVE_TAG', 'SMART_COLLAR', 'ACTIVITY_SENSOR', 'TEMP_SENSOR');

-- CreateEnum
CREATE TYPE "RfidTagStatus" AS ENUM ('ACTIVE', 'RETIRED', 'LOST', 'DAMAGED', 'BLOCKED');

-- CreateEnum
CREATE TYPE "RfidAssignmentEndReason" AS ENUM ('REPLACED', 'LOST', 'SOLD', 'DEATH', 'ERROR');

-- CreateEnum
CREATE TYPE "RfidVendor" AS ENUM ('ZEBRA', 'GALLAGHER', 'ALLFLEX', 'DATAMARS', 'GENERIC');

-- CreateEnum
CREATE TYPE "RfidCaptureMethod" AS ENUM ('USB_HID', 'BLUETOOTH', 'VENDOR_API', 'FIXED', 'MANUAL');

-- CreateEnum
CREATE TYPE "RfidMountType" AS ENUM ('CORRAL', 'SCALE', 'GATE', 'RACE', 'HANDHELD', 'MOBILE');

-- CreateEnum
CREATE TYPE "RfidReaderStatus" AS ENUM ('ONLINE', 'OFFLINE', 'RECONNECTING', 'ERROR', 'DISABLED');

-- CreateEnum
CREATE TYPE "RfidLocationPurpose" AS ENUM ('SCALE', 'GATE', 'CORRAL', 'RACE', 'WATER_POINT', 'OTHER');

-- CreateEnum
CREATE TYPE "RfidReadOutcome" AS ENUM ('RESOLVED', 'UNKNOWN_TAG', 'UNASSIGNED', 'DUPLICATE', 'INVALID');

-- CreateEnum
CREATE TYPE "RfidOperation" AS ENUM ('LOOKUP', 'WEIGHING', 'HEALTH', 'REPRO', 'PADDOCK_IO', 'INVENTORY');

-- CreateEnum
CREATE TYPE "RfidAlertType" AS ENUM ('UNKNOWN_TAG', 'DUPLICATE', 'READER_OFFLINE', 'CLONE_SUSPECTED', 'LOW_BATTERY', 'MISSING_ANIMAL', 'ANOMALOUS_MOVEMENT');

-- CreateEnum
CREATE TYPE "RfidAlertSeverity" AS ENUM ('INFO', 'WARNING', 'CRITICAL');

-- CreateEnum
CREATE TYPE "RfidLogLevel" AS ENUM ('DEBUG', 'INFO', 'WARN', 'ERROR');

-- CreateTable
CREATE TABLE "rfid_tags" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "epc" TEXT NOT NULL,
    "raw_value" TEXT,
    "tag_class" "RfidTagClass" NOT NULL,
    "tag_type" "RfidTagType" NOT NULL,
    "protocol" TEXT,
    "country_code" TEXT,
    "manufacturer" TEXT,
    "status" "RfidTagStatus" NOT NULL DEFAULT 'ACTIVE',
    "battery_pct" INTEGER,
    "last_seen_at" TIMESTAMP(3),
    "metadata" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rfid_tags_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfid_assignments" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "tag_id" UUID NOT NULL,
    "animal_id" UUID NOT NULL,
    "assigned_at" TIMESTAMP(3) NOT NULL,
    "removed_at" TIMESTAMP(3),
    "assigned_by_id" UUID,
    "removed_reason" "RfidAssignmentEndReason",
    "replaced_by_tag_id" UUID,
    "notes" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rfid_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfid_reader_locations" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "farm_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "purpose" "RfidLocationPurpose" NOT NULL,
    "paddock_id" UUID,
    "latitude" DECIMAL(10,7),
    "longitude" DECIMAL(10,7),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rfid_reader_locations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfid_reader_groups" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rfid_reader_groups_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfid_readers" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "vendor" "RfidVendor" NOT NULL,
    "capture_method" "RfidCaptureMethod" NOT NULL,
    "mount_type" "RfidMountType" NOT NULL,
    "location_id" UUID,
    "group_id" UUID,
    "serial_number" TEXT,
    "firmware" TEXT,
    "connection_ref" TEXT,
    "vendor_config" JSONB,
    "scale_id" UUID,
    "debounce_seconds" INTEGER NOT NULL DEFAULT 5,
    "status" "RfidReaderStatus" NOT NULL DEFAULT 'OFFLINE',
    "last_heartbeat_at" TIMESTAMP(3),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "rfid_readers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfid_read_events" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "client_read_id" TEXT,
    "epc" TEXT NOT NULL,
    "tag_id" UUID,
    "animal_id" UUID,
    "reader_id" UUID,
    "location_id" UUID,
    "source" "RfidCaptureMethod" NOT NULL,
    "occurred_at" TIMESTAMP(3) NOT NULL,
    "recorded_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "outcome" "RfidReadOutcome" NOT NULL DEFAULT 'RESOLVED',
    "operation" "RfidOperation",
    "telemetry" JSONB,
    "actor_id" UUID,
    "device_id" TEXT,
    "ip_address" TEXT,
    "animal_event_id" UUID,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rfid_read_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfid_alerts" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "type" "RfidAlertType" NOT NULL,
    "severity" "RfidAlertSeverity" NOT NULL DEFAULT 'WARNING',
    "reader_id" UUID,
    "animal_id" UUID,
    "epc" TEXT,
    "message" TEXT NOT NULL,
    "dedupe_key" TEXT,
    "resolved_at" TIMESTAMP(3),
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rfid_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rfid_device_logs" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "reader_id" UUID NOT NULL,
    "level" "RfidLogLevel" NOT NULL DEFAULT 'INFO',
    "event" TEXT NOT NULL,
    "detail" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "rfid_device_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "rfid_tags_organization_id_status_idx" ON "rfid_tags"("organization_id", "status");

-- CreateIndex
CREATE INDEX "rfid_tags_organization_id_tag_type_idx" ON "rfid_tags"("organization_id", "tag_type");

-- CreateIndex
CREATE UNIQUE INDEX "rfid_tags_organization_id_epc_key" ON "rfid_tags"("organization_id", "epc");

-- CreateIndex
CREATE INDEX "rfid_assignments_animal_id_removed_at_idx" ON "rfid_assignments"("animal_id", "removed_at");

-- CreateIndex
CREATE INDEX "rfid_assignments_tag_id_removed_at_idx" ON "rfid_assignments"("tag_id", "removed_at");

-- CreateIndex
CREATE INDEX "rfid_assignments_organization_id_assigned_at_idx" ON "rfid_assignments"("organization_id", "assigned_at");

-- CreateIndex
CREATE INDEX "rfid_reader_locations_organization_id_farm_id_idx" ON "rfid_reader_locations"("organization_id", "farm_id");

-- CreateIndex
CREATE UNIQUE INDEX "rfid_reader_groups_organization_id_name_key" ON "rfid_reader_groups"("organization_id", "name");

-- CreateIndex
CREATE INDEX "rfid_readers_organization_id_status_idx" ON "rfid_readers"("organization_id", "status");

-- CreateIndex
CREATE INDEX "rfid_readers_organization_id_capture_method_idx" ON "rfid_readers"("organization_id", "capture_method");

-- CreateIndex
CREATE INDEX "rfid_read_events_organization_id_occurred_at_idx" ON "rfid_read_events"("organization_id", "occurred_at");

-- CreateIndex
CREATE INDEX "rfid_read_events_animal_id_occurred_at_idx" ON "rfid_read_events"("animal_id", "occurred_at");

-- CreateIndex
CREATE INDEX "rfid_read_events_reader_id_occurred_at_idx" ON "rfid_read_events"("reader_id", "occurred_at");

-- CreateIndex
CREATE INDEX "rfid_read_events_organization_id_outcome_idx" ON "rfid_read_events"("organization_id", "outcome");

-- CreateIndex
CREATE INDEX "rfid_read_events_epc_occurred_at_idx" ON "rfid_read_events"("epc", "occurred_at");

-- CreateIndex
CREATE UNIQUE INDEX "rfid_read_events_organization_id_client_read_id_key" ON "rfid_read_events"("organization_id", "client_read_id");

-- CreateIndex
CREATE INDEX "rfid_alerts_organization_id_type_resolved_at_idx" ON "rfid_alerts"("organization_id", "type", "resolved_at");

-- CreateIndex
CREATE UNIQUE INDEX "rfid_alerts_organization_id_dedupe_key_key" ON "rfid_alerts"("organization_id", "dedupe_key");

-- CreateIndex
CREATE INDEX "rfid_device_logs_reader_id_created_at_idx" ON "rfid_device_logs"("reader_id", "created_at");

-- AddForeignKey
ALTER TABLE "rfid_assignments" ADD CONSTRAINT "rfid_assignments_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "rfid_tags"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_assignments" ADD CONSTRAINT "rfid_assignments_animal_id_fkey" FOREIGN KEY ("animal_id") REFERENCES "animals"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_reader_locations" ADD CONSTRAINT "rfid_reader_locations_farm_id_fkey" FOREIGN KEY ("farm_id") REFERENCES "farms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_readers" ADD CONSTRAINT "rfid_readers_location_id_fkey" FOREIGN KEY ("location_id") REFERENCES "rfid_reader_locations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_readers" ADD CONSTRAINT "rfid_readers_group_id_fkey" FOREIGN KEY ("group_id") REFERENCES "rfid_reader_groups"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_read_events" ADD CONSTRAINT "rfid_read_events_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "rfid_tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_read_events" ADD CONSTRAINT "rfid_read_events_reader_id_fkey" FOREIGN KEY ("reader_id") REFERENCES "rfid_readers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_alerts" ADD CONSTRAINT "rfid_alerts_reader_id_fkey" FOREIGN KEY ("reader_id") REFERENCES "rfid_readers"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "rfid_device_logs" ADD CONSTRAINT "rfid_device_logs_reader_id_fkey" FOREIGN KEY ("reader_id") REFERENCES "rfid_readers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

