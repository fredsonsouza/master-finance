-- Block 2: Item history events for manual cost, stock and status adjustments
-- 100% Idempotent migration safe for production VPS deploys

DO $$ BEGIN
  CREATE TYPE "ItemHistoryEventType" AS ENUM ('COST_ADJUSTMENT', 'STOCK_ADJUSTMENT', 'STATUS_CHANGE');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "item_history_events" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "userId" TEXT,
    "eventType" "ItemHistoryEventType" NOT NULL,
    "previousValue" DOUBLE PRECISION,
    "newValue" DOUBLE PRECISION,
    "previousQty" INTEGER,
    "newQty" INTEGER,
    "notes" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_history_events_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "item_history_events_itemId_createdAt_idx"
  ON "item_history_events"("itemId", "createdAt" DESC);

DO $$ BEGIN
  ALTER TABLE "item_history_events"
    ADD CONSTRAINT "item_history_events_itemId_fkey"
    FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "item_history_events"
    ADD CONSTRAINT "item_history_events_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
