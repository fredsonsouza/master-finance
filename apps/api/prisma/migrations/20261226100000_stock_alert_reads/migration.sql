-- Per-user read state for stock alert notifications (pendências e informações)
-- 100% Idempotent migration safe for production VPS deploys

CREATE TABLE IF NOT EXISTS "stock_alert_reads" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "alertKey" TEXT NOT NULL,
    "readAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "stock_alert_reads_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "stock_alert_reads_userId_alertKey_key"
  ON "stock_alert_reads"("userId", "alertKey");

CREATE INDEX IF NOT EXISTS "stock_alert_reads_userId_idx"
  ON "stock_alert_reads"("userId");

DO $$ BEGIN
  ALTER TABLE "stock_alert_reads"
    ADD CONSTRAINT "stock_alert_reads_userId_fkey"
    FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
