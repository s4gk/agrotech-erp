-- Idempotencia de escrituras de la app (cola offline). Ver model ClientRequest.
-- SIN APLICAR: revisar y aplicar con el deploy (prisma migrate deploy).

-- CreateTable
CREATE TABLE "client_requests" (
    "id" UUID NOT NULL DEFAULT uuid_generate_v4(),
    "organization_id" UUID NOT NULL,
    "client_request_id" TEXT NOT NULL,
    "method" TEXT NOT NULL,
    "path" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'PENDING',
    "response_body" JSONB,
    "created_at" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMP(3),

    CONSTRAINT "client_requests_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "client_requests_organization_id_client_request_id_key" ON "client_requests"("organization_id", "client_request_id");

-- CreateIndex
CREATE INDEX "client_requests_created_at_idx" ON "client_requests"("created_at");
