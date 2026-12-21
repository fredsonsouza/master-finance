-- Block 1: Stock Discard (operationKind DISCARD + discardReason), Item active flag, SEFAZ NF-e notes
-- 100% Idempotent migration safe for production VPS deploys

ALTER TYPE "StockOperationKind" ADD VALUE IF NOT EXISTS 'DISCARD';

DO $$ BEGIN
  CREATE TYPE "StockDiscardReason" AS ENUM ('EXPIRATION', 'DAMAGE', 'CONTAMINATION', 'OTHER');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "items"
  ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true;

CREATE INDEX IF NOT EXISTS "items_active_idx" ON "items"("active");

ALTER TABLE "stock_movements"
  ADD COLUMN IF NOT EXISTS "discardReason" "StockDiscardReason";

ALTER TABLE "sefaz_inbox_documents"
  ADD COLUMN IF NOT EXISTS "notes" TEXT;
