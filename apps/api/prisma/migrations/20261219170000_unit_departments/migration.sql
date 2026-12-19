-- Granular Unit <-> Department (N:N) linking for separate evaluation podiums
-- 100% Idempotent migration safe for production VPS deploys

CREATE TABLE IF NOT EXISTS "unit_departments" (
    "id" TEXT NOT NULL,
    "unitId" TEXT NOT NULL,
    "departmentId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "unit_departments_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "unit_departments_unitId_departmentId_key"
  ON "unit_departments"("unitId", "departmentId");
CREATE INDEX IF NOT EXISTS "unit_departments_unitId_idx"
  ON "unit_departments"("unitId");
CREATE INDEX IF NOT EXISTS "unit_departments_departmentId_idx"
  ON "unit_departments"("departmentId");

DO $$ BEGIN
  ALTER TABLE "unit_departments"
    ADD CONSTRAINT "unit_departments_unitId_fkey"
    FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "unit_departments"
    ADD CONSTRAINT "unit_departments_departmentId_fkey"
    FOREIGN KEY ("departmentId") REFERENCES "departments"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
