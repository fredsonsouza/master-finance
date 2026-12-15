-- Phase 2: Inventory Modernization — Suppliers, SupplierProductMap, Partners (Conveniados), NF-e XML Import & Sale/Transfer support
-- 100% idempotent DDL migration safe for production deployment via `prisma migrate deploy`

-- 1. Create `suppliers` table
CREATE TABLE IF NOT EXISTS "suppliers" (
    "id" TEXT NOT NULL,
    "cnpj" TEXT NOT NULL,
    "legalName" TEXT NOT NULL,
    "tradeName" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "city" TEXT,
    "state" TEXT,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "suppliers_cnpj_key" ON "suppliers"("cnpj");
CREATE INDEX IF NOT EXISTS "suppliers_legalName_idx" ON "suppliers"("legalName");

-- 2. Create `supplier_product_maps` table (memorized supplier cProd -> ItemVariant + conversionFactor)
CREATE TABLE IF NOT EXISTS "supplier_product_maps" (
    "id" TEXT NOT NULL,
    "supplierId" TEXT NOT NULL,
    "supplierProductCode" TEXT NOT NULL,
    "supplierProductName" TEXT,
    "supplierUnit" TEXT,
    "variantId" TEXT NOT NULL,
    "conversionFactor" DOUBLE PRECISION NOT NULL DEFAULT 1,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "supplier_product_maps_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "supplier_product_maps_supplierId_supplierProductCode_key"
    ON "supplier_product_maps"("supplierId", "supplierProductCode");
CREATE INDEX IF NOT EXISTS "supplier_product_maps_variantId_idx" ON "supplier_product_maps"("variantId");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supplier_product_maps_supplierId_fkey') THEN
        ALTER TABLE "supplier_product_maps"
            ADD CONSTRAINT "supplier_product_maps_supplierId_fkey"
            FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'supplier_product_maps_variantId_fkey') THEN
        ALTER TABLE "supplier_product_maps"
            ADD CONSTRAINT "supplier_product_maps_variantId_fkey"
            FOREIGN KEY ("variantId") REFERENCES "item_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
    END IF;
END $$;

-- 3. Create `partners` table (Conveniados / external buyers with default markup %)
CREATE TABLE IF NOT EXISTS "partners" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "document" TEXT,
    "phone" TEXT,
    "email" TEXT,
    "defaultMarkupPercent" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "notes" TEXT,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "partners_name_idx" ON "partners"("name");

-- 4. Add Phase 2 columns to `stock_batches`
ALTER TABLE "stock_batches" ADD COLUMN IF NOT EXISTS "supplierId" TEXT;
ALTER TABLE "stock_batches" ADD COLUMN IF NOT EXISTS "nfeAccessKey" TEXT;
CREATE INDEX IF NOT EXISTS "stock_batches_supplierId_idx" ON "stock_batches"("supplierId");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_batches_supplierId_fkey') THEN
        ALTER TABLE "stock_batches"
            ADD CONSTRAINT "stock_batches_supplierId_fkey"
            FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 5. Add `partnerId` to `stock_requesters`
ALTER TABLE "stock_requesters" ADD COLUMN IF NOT EXISTS "partnerId" TEXT;
CREATE INDEX IF NOT EXISTS "stock_requesters_partnerId_idx" ON "stock_requesters"("partnerId");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_requesters_partnerId_fkey') THEN
        ALTER TABLE "stock_requesters"
            ADD CONSTRAINT "stock_requesters_partnerId_fkey"
            FOREIGN KEY ("partnerId") REFERENCES "partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 6. Add Phase 2 columns to `stock_movements`
ALTER TABLE "stock_movements" ADD COLUMN IF NOT EXISTS "supplierId" TEXT;
ALTER TABLE "stock_movements" ADD COLUMN IF NOT EXISTS "partnerId" TEXT;
ALTER TABLE "stock_movements" ADD COLUMN IF NOT EXISTS "invoiceNumber" TEXT;
ALTER TABLE "stock_movements" ADD COLUMN IF NOT EXISTS "nfeAccessKey" TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS "stock_movements_nfeAccessKey_key" ON "stock_movements"("nfeAccessKey");
CREATE INDEX IF NOT EXISTS "stock_movements_supplierId_idx" ON "stock_movements"("supplierId");
CREATE INDEX IF NOT EXISTS "stock_movements_partnerId_idx" ON "stock_movements"("partnerId");

DO $$ BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_supplierId_fkey') THEN
        ALTER TABLE "stock_movements"
            ADD CONSTRAINT "stock_movements_supplierId_fkey"
            FOREIGN KEY ("supplierId") REFERENCES "suppliers"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'stock_movements_partnerId_fkey') THEN
        ALTER TABLE "stock_movements"
            ADD CONSTRAINT "stock_movements_partnerId_fkey"
            FOREIGN KEY ("partnerId") REFERENCES "partners"("id") ON DELETE SET NULL ON UPDATE CASCADE;
    END IF;
END $$;

-- 7. Add Phase 2 pricing & transfer reversal columns to `transactions`
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "destinationStockBatchId" TEXT;
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "unitCost" DOUBLE PRECISION;
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "markupPercent" DOUBLE PRECISION;
ALTER TABLE "transactions" ADD COLUMN IF NOT EXISTS "saleUnitPrice" DOUBLE PRECISION;
