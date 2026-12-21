-- Block 3: Kit / Combo support (Item.isKit + item_kit_components)
-- 100% Idempotent migration safe for production VPS deploys

ALTER TABLE "items"
  ADD COLUMN IF NOT EXISTS "isKit" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "item_kit_components" (
    "id" TEXT NOT NULL,
    "kitItemId" TEXT NOT NULL,
    "componentItemId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "item_kit_components_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "item_kit_components_kitItemId_componentItemId_key"
  ON "item_kit_components"("kitItemId", "componentItemId");
CREATE INDEX IF NOT EXISTS "item_kit_components_kitItemId_idx"
  ON "item_kit_components"("kitItemId");
CREATE INDEX IF NOT EXISTS "item_kit_components_componentItemId_idx"
  ON "item_kit_components"("componentItemId");

DO $$ BEGIN
  ALTER TABLE "item_kit_components"
    ADD CONSTRAINT "item_kit_components_kitItemId_fkey"
    FOREIGN KEY ("kitItemId") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "item_kit_components"
    ADD CONSTRAINT "item_kit_components_componentItemId_fkey"
    FOREIGN KEY ("componentItemId") REFERENCES "items"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
