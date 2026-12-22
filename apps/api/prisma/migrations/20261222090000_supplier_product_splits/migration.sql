-- Item #26: NF-e Kit Segregation (1->N memorized splits per supplier product code)
-- 100% Idempotent migration safe for production VPS deploys

ALTER TABLE "supplier_product_maps"
  ADD COLUMN IF NOT EXISTS "isSplit" BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS "supplier_product_splits" (
    "id" TEXT NOT NULL,
    "productMapId" TEXT NOT NULL,
    "variantId" TEXT NOT NULL,
    "quantityPerPack" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "costSharePercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_product_splits_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "supplier_product_splits_productMapId_idx"
  ON "supplier_product_splits"("productMapId");
CREATE INDEX IF NOT EXISTS "supplier_product_splits_variantId_idx"
  ON "supplier_product_splits"("variantId");

DO $$ BEGIN
  ALTER TABLE "supplier_product_splits"
    ADD CONSTRAINT "supplier_product_splits_productMapId_fkey"
    FOREIGN KEY ("productMapId") REFERENCES "supplier_product_maps"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "supplier_product_splits"
    ADD CONSTRAINT "supplier_product_splits_variantId_fkey"
    FOREIGN KEY ("variantId") REFERENCES "item_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
