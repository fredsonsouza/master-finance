-- Phase 4: Paperless Material Requests (StockRequest & StockRequestItem)
-- 100% idempotent DDL migration safe for production deployment via `prisma migrate deploy`

DO $$ BEGIN
    CREATE TYPE "StockRequestStatus" AS ENUM ('PENDING', 'DELIVERED', 'RECEIVED', 'REJECTED', 'CANCELLED');
EXCEPTION
    WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "stock_requests" (
    "id" TEXT NOT NULL,
    "code" TEXT NOT NULL,
    "status" "StockRequestStatus" NOT NULL DEFAULT 'PENDING',
    "unitId" TEXT NOT NULL,
    "sectorId" TEXT NOT NULL,
    "requesterUserId" TEXT NOT NULL,
    "reviewedByUserId" TEXT,
    "reviewedAt" TIMESTAMP(3),
    "movementId" TEXT,
    "receivedAt" TIMESTAMP(3),
    "receivedByUserId" TEXT,
    "notes" TEXT,
    "reviewNotes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_requests_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "stock_requests_code_key" ON "stock_requests"("code");
CREATE UNIQUE INDEX IF NOT EXISTS "stock_requests_movementId_key" ON "stock_requests"("movementId");
CREATE INDEX IF NOT EXISTS "stock_requests_status_createdAt_idx" ON "stock_requests"("status", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "stock_requests_unitId_status_idx" ON "stock_requests"("unitId", "status");
CREATE INDEX IF NOT EXISTS "stock_requests_requesterUserId_createdAt_idx" ON "stock_requests"("requesterUserId", "createdAt" DESC);

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_requests_unitId_fkey') THEN
        ALTER TABLE "stock_requests"
            ADD CONSTRAINT "stock_requests_unitId_fkey"
            FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_requests_sectorId_fkey') THEN
        ALTER TABLE "stock_requests"
            ADD CONSTRAINT "stock_requests_sectorId_fkey"
            FOREIGN KEY ("sectorId") REFERENCES "sectors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_requests_requesterUserId_fkey') THEN
        ALTER TABLE "stock_requests"
            ADD CONSTRAINT "stock_requests_requesterUserId_fkey"
            FOREIGN KEY ("requesterUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_requests_reviewedByUserId_fkey') THEN
        ALTER TABLE "stock_requests"
            ADD CONSTRAINT "stock_requests_reviewedByUserId_fkey"
            FOREIGN KEY ("reviewedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_requests_movementId_fkey') THEN
        ALTER TABLE "stock_requests"
            ADD CONSTRAINT "stock_requests_movementId_fkey"
            FOREIGN KEY ("movementId") REFERENCES "stock_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_requests_receivedByUserId_fkey') THEN
        ALTER TABLE "stock_requests"
            ADD CONSTRAINT "stock_requests_receivedByUserId_fkey"
            FOREIGN KEY ("receivedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS "stock_request_items" (
    "id" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "preferredVariantId" TEXT,
    "requestedQuantity" INTEGER NOT NULL,
    "approvedQuantity" INTEGER,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_request_items_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "stock_request_items_requestId_idx" ON "stock_request_items"("requestId");
CREATE INDEX IF NOT EXISTS "stock_request_items_itemId_idx" ON "stock_request_items"("itemId");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_request_items_requestId_fkey') THEN
        ALTER TABLE "stock_request_items"
            ADD CONSTRAINT "stock_request_items_requestId_fkey"
            FOREIGN KEY ("requestId") REFERENCES "stock_requests"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_request_items_itemId_fkey') THEN
        ALTER TABLE "stock_request_items"
            ADD CONSTRAINT "stock_request_items_itemId_fkey"
            FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_request_items_preferredVariantId_fkey') THEN
        ALTER TABLE "stock_request_items"
            ADD CONSTRAINT "stock_request_items_preferredVariantId_fkey"
            FOREIGN KEY ("preferredVariantId") REFERENCES "item_variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;
