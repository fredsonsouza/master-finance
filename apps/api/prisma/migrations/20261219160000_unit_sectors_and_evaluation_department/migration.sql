-- Granular Unit <-> Sector (N:N) linking and Evaluation Department/Podium separation
-- 100% Idempotent migration safe for production VPS deploys

CREATE TABLE IF NOT EXISTS "unit_sectors" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "sectorId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unit_sectors_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "unit_sectors_unitId_sectorId_key" ON "unit_sectors"("unitId", "sectorId");
CREATE INDEX IF NOT EXISTS "unit_sectors_unitId_idx" ON "unit_sectors"("unitId");
CREATE INDEX IF NOT EXISTS "unit_sectors_sectorId_idx" ON "unit_sectors"("sectorId");

DO $$ BEGIN
  ALTER TABLE "unit_sectors"
    ADD CONSTRAINT "unit_sectors_unitId_fkey"
    FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "unit_sectors"
    ADD CONSTRAINT "unit_sectors_sectorId_fkey"
    FOREIGN KEY ("sectorId") REFERENCES "sectors"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "departments"
  ADD COLUMN IF NOT EXISTS "separatePodium" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "evaluations"
  ADD COLUMN IF NOT EXISTS "departmentId" TEXT;

CREATE INDEX IF NOT EXISTS "evaluations_unitId_departmentId_createdAt_idx"
  ON "evaluations"("unitId", "departmentId", "createdAt" DESC);

DO $$ BEGIN
  ALTER TABLE "evaluations"
    ADD CONSTRAINT "evaluations_departmentId_fkey"
    FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
