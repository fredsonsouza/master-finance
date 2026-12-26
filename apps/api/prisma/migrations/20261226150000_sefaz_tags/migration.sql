-- Custom single tag per SEFAZ NF-e inbox document (destination classification)
-- 100% Idempotent migration safe for production VPS deploys

CREATE TABLE IF NOT EXISTS "sefaz_tags" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "color" TEXT NOT NULL DEFAULT 'slate',
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sefaz_tags_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "sefaz_tags_name_key"
  ON "sefaz_tags"("name");

CREATE INDEX IF NOT EXISTS "sefaz_tags_active_sortOrder_idx"
  ON "sefaz_tags"("active", "sortOrder");

ALTER TABLE "sefaz_inbox_documents"
  ADD COLUMN IF NOT EXISTS "tagId" TEXT;

CREATE INDEX IF NOT EXISTS "sefaz_inbox_documents_tagId_idx"
  ON "sefaz_inbox_documents"("tagId");

DO $$ BEGIN
  ALTER TABLE "sefaz_inbox_documents"
    ADD CONSTRAINT "sefaz_inbox_documents_tagId_fkey"
    FOREIGN KEY ("tagId") REFERENCES "sefaz_tags"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

-- Seed default destination tags requested by the stock team
INSERT INTO "sefaz_tags" ("id", "name", "color", "sortOrder", "active", "createdAt", "updatedAt")
VALUES
  ('01950000-0000-7000-8000-000000000001', '1 - ESTOQUE', 'emerald', 1, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('01950000-0000-7000-8000-000000000002', '2 - MERCADO LIV', 'amber', 2, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('01950000-0000-7000-8000-000000000003', '3 - OUTROS', 'slate', 3, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('01950000-0000-7000-8000-000000000004', '4 - CANCE/DEVLÇ', 'rose', 4, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('01950000-0000-7000-8000-000000000005', '5 - EQUIPAMENTO', 'blue', 5, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP),
  ('01950000-0000-7000-8000-000000000006', '6 - TERCEIROS', 'violet', 6, true, CURRENT_TIMESTAMP, CURRENT_TIMESTAMP)
ON CONFLICT ("name") DO NOTHING;
