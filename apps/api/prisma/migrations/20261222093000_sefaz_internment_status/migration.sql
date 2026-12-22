-- Item #25: Track SEFAZ-RR internment confirmation status for interstate NF-es (UF != 14)
-- 100% Idempotent migration safe for production VPS deploys

DO $$ BEGIN
  CREATE TYPE "SefazInternmentStatus" AS ENUM ('NOT_APPLICABLE', 'PENDING', 'CONFIRMED', 'NOT_FOUND');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

ALTER TABLE "sefaz_inbox_documents"
  ADD COLUMN IF NOT EXISTS "internmentStatus" "SefazInternmentStatus" NOT NULL DEFAULT 'PENDING';

ALTER TABLE "sefaz_inbox_documents"
  ADD COLUMN IF NOT EXISTS "internmentCheckedAt" TIMESTAMP(3);

UPDATE "sefaz_inbox_documents"
  SET "internmentStatus" = 'NOT_APPLICABLE'
  WHERE "accessKey" LIKE '14%' AND "internmentStatus" = 'PENDING';
