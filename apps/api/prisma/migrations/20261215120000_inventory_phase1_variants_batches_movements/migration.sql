-- Phase 1 Inventory Modernization: Sub-items (ItemVariant), Lots (StockBatch),
-- Third-Party Requesters (StockRequester), Grouped Movements (StockMovement),
-- and safe idempotent backfill of existing items, balances, and transactions.

-- 1. Enums (idempotent)
DO $$ BEGIN
  CREATE TYPE "StockOperationKind" AS ENUM ('ENTRY_MANUAL', 'ENTRY_XML', 'EXIT_INTERNAL', 'EXIT_SALE', 'TRANSFER');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE "StockReceiptStatus" AS ENUM ('PENDING', 'CONFIRMED');
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 2. Enhance items table
ALTER TABLE "items"
  ADD COLUMN IF NOT EXISTS "unitOfMeasure" TEXT NOT NULL DEFAULT 'UN',
  ADD COLUMN IF NOT EXISTS "minQuantity" INTEGER,
  ADD COLUMN IF NOT EXISTS "idealQuantity" INTEGER,
  ADD COLUMN IF NOT EXISTS "requiresExpiration" BOOLEAN NOT NULL DEFAULT false;

-- 3. Create item_variants table
CREATE TABLE IF NOT EXISTS "item_variants" (
  "id" TEXT NOT NULL,
  "itemId" TEXT NOT NULL,
  "brandName" TEXT NOT NULL DEFAULT 'Padrão',
  "sku" TEXT,
  "ean" TEXT,
  "ncm" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "item_variants_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "item_variants_itemId_brandName_key" ON "item_variants"("itemId", "brandName");
CREATE INDEX IF NOT EXISTS "item_variants_itemId_idx" ON "item_variants"("itemId");
CREATE INDEX IF NOT EXISTS "item_variants_ean_idx" ON "item_variants"("ean");

DO $$ BEGIN
  ALTER TABLE "item_variants"
    ADD CONSTRAINT "item_variants_itemId_fkey"
    FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 4. Create stock_batches table
CREATE TABLE IF NOT EXISTS "stock_batches" (
  "id" TEXT NOT NULL,
  "variantId" TEXT NOT NULL,
  "unitId" TEXT NOT NULL,
  "batchNumber" TEXT,
  "manufacturedAt" TIMESTAMP(3),
  "expirationDate" TIMESTAMP(3),
  "unitCost" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "initialQuantity" INTEGER NOT NULL DEFAULT 0,
  "currentQuantity" INTEGER NOT NULL DEFAULT 0,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "stock_batches_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "stock_batches_variantId_unitId_expirationDate_batchNumber_idx"
  ON "stock_batches"("variantId", "unitId", "expirationDate", "batchNumber");
CREATE INDEX IF NOT EXISTS "stock_batches_unitId_currentQuantity_idx"
  ON "stock_batches"("unitId", "currentQuantity");
CREATE INDEX IF NOT EXISTS "stock_batches_expirationDate_idx"
  ON "stock_batches"("expirationDate");

DO $$ BEGIN
  ALTER TABLE "stock_batches"
    ADD CONSTRAINT "stock_batches_variantId_fkey"
    FOREIGN KEY ("variantId") REFERENCES "item_variants"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "stock_batches"
    ADD CONSTRAINT "stock_batches_unitId_fkey"
    FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 5. Create stock_requesters table (third-party / external requesters per unit)
CREATE TABLE IF NOT EXISTS "stock_requesters" (
  "id" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "document" TEXT,
  "phone" TEXT,
  "notes" TEXT,
  "active" BOOLEAN NOT NULL DEFAULT true,
  "unitId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "stock_requesters_pkey" PRIMARY KEY ("id")
);

CREATE INDEX IF NOT EXISTS "stock_requesters_unitId_active_idx" ON "stock_requesters"("unitId", "active");

DO $$ BEGIN
  ALTER TABLE "stock_requesters"
    ADD CONSTRAINT "stock_requesters_unitId_fkey"
    FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 6. Create stock_movements table (grouped header with unique readable code)
CREATE TABLE IF NOT EXISTS "stock_movements" (
  "id" TEXT NOT NULL,
  "code" TEXT NOT NULL,
  "type" "TransactionType" NOT NULL,
  "operationKind" "StockOperationKind" NOT NULL DEFAULT 'EXIT_INTERNAL',
  "date" TIMESTAMP(3) NOT NULL,
  "month" TEXT NOT NULL,
  "unitId" TEXT NOT NULL,
  "destinationUnitId" TEXT,
  "sectorId" TEXT,
  "operatorUserId" TEXT NOT NULL,
  "requesterUserId" TEXT,
  "requesterThirdPartyId" TEXT,
  "requesterName" TEXT,
  "receiptStatus" "StockReceiptStatus" NOT NULL DEFAULT 'PENDING',
  "receivedAt" TIMESTAMP(3),
  "receivedByUserId" TEXT,
  "notes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "stock_movements_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "stock_movements_code_key" ON "stock_movements"("code");
CREATE INDEX IF NOT EXISTS "stock_movements_unitId_date_idx" ON "stock_movements"("unitId", "date" DESC);
CREATE INDEX IF NOT EXISTS "stock_movements_type_date_idx" ON "stock_movements"("type", "date" DESC);
CREATE INDEX IF NOT EXISTS "stock_movements_month_unitId_idx" ON "stock_movements"("month", "unitId");
CREATE INDEX IF NOT EXISTS "stock_movements_sectorId_idx" ON "stock_movements"("sectorId");

DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_unitId_fkey"
    FOREIGN KEY ("unitId") REFERENCES "units"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_destinationUnitId_fkey"
    FOREIGN KEY ("destinationUnitId") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_sectorId_fkey"
    FOREIGN KEY ("sectorId") REFERENCES "sectors"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_operatorUserId_fkey"
    FOREIGN KEY ("operatorUserId") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_requesterUserId_fkey"
    FOREIGN KEY ("requesterUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_requesterThirdPartyId_fkey"
    FOREIGN KEY ("requesterThirdPartyId") REFERENCES "stock_requesters"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "stock_movements"
    ADD CONSTRAINT "stock_movements_receivedByUserId_fkey"
    FOREIGN KEY ("receivedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 7. Enhance transactions table with links to StockMovement, ItemVariant, and StockBatch
ALTER TABLE "transactions"
  ADD COLUMN IF NOT EXISTS "movementId" TEXT,
  ADD COLUMN IF NOT EXISTS "variantId" TEXT,
  ADD COLUMN IF NOT EXISTS "stockBatchId" TEXT,
  ADD COLUMN IF NOT EXISTS "expiredOverrideConfirmed" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS "expiredOverrideReason" TEXT;

CREATE INDEX IF NOT EXISTS "transactions_movementId_idx" ON "transactions"("movementId");
CREATE INDEX IF NOT EXISTS "transactions_variantId_idx" ON "transactions"("variantId");
CREATE INDEX IF NOT EXISTS "transactions_stockBatchId_idx" ON "transactions"("stockBatchId");

DO $$ BEGIN
  ALTER TABLE "transactions"
    ADD CONSTRAINT "transactions_movementId_fkey"
    FOREIGN KEY ("movementId") REFERENCES "stock_movements"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "transactions"
    ADD CONSTRAINT "transactions_variantId_fkey"
    FOREIGN KEY ("variantId") REFERENCES "item_variants"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE "transactions"
    ADD CONSTRAINT "transactions_stockBatchId_fkey"
    FOREIGN KEY ("stockBatchId") REFERENCES "stock_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION
  WHEN duplicate_object THEN NULL;
END $$;

-- 8. Safe Backfill: Create default "Padrão" variant for every existing Item
INSERT INTO "item_variants" ("id", "itemId", "brandName", "active", "createdAt", "updatedAt")
SELECT
  gen_random_uuid()::text,
  i."id",
  'Padrão',
  true,
  COALESCE(i."createdAt", CURRENT_TIMESTAMP),
  CURRENT_TIMESTAMP
FROM "items" i
WHERE NOT EXISTS (
  SELECT 1 FROM "item_variants" v WHERE v."itemId" = i."id"
);

-- 9. Safe Backfill: Link historical transactions without variantId to their Item's default variant
UPDATE "transactions" t
SET "variantId" = (
  SELECT v."id"
  FROM "item_variants" v
  WHERE v."itemId" = t."itemId"
  ORDER BY v."createdAt" ASC
  LIMIT 1
)
WHERE t."variantId" IS NULL;

-- 10. Safe Backfill: Create consolidated initial StockBatch per (variant, unit) from historical balances
INSERT INTO "stock_batches" (
  "id",
  "variantId",
  "unitId",
  "batchNumber",
  "unitCost",
  "initialQuantity",
  "currentQuantity",
  "notes",
  "createdAt",
  "updatedAt"
)
SELECT
  gen_random_uuid()::text,
  v."id",
  agg."unitId",
  'SALDO-INICIAL',
  COALESCE(agg."lastCost", i."value", 0),
  agg."netQty",
  agg."netQty",
  'Lote consolidado automaticamente na migração de estoque (Fase 1)',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
FROM (
  SELECT
    t."itemId",
    t."unitId",
    GREATEST(
      0,
      COALESCE(MAX(i2."quantity"), 0) +
      SUM(CASE WHEN t."type" = 'ENTRY' THEN t."quantity" ELSE -t."quantity" END)
    )::integer AS "netQty",
    (
      SELECT t2."value"
      FROM "transactions" t2
      WHERE t2."itemId" = t."itemId" AND t2."unitId" = t."unitId" AND t2."type" = 'ENTRY'
      ORDER BY t2."date" DESC, t2."createdAt" DESC
      LIMIT 1
    ) AS "lastCost"
  FROM "transactions" t
  INNER JOIN "items" i2 ON i2."id" = t."itemId"
  GROUP BY t."itemId", t."unitId"
) agg
INNER JOIN "items" i ON i."id" = agg."itemId"
INNER JOIN "item_variants" v ON v."itemId" = i."id" AND v."brandName" = 'Padrão'
WHERE agg."netQty" > 0
  AND NOT EXISTS (
    SELECT 1 FROM "stock_batches" sb
    WHERE sb."variantId" = v."id" AND sb."unitId" = agg."unitId"
  );

-- 11. Safe Backfill: Group existing transactions without movementId into StockMovement headers
WITH grouped_tx AS (
  SELECT
    COALESCE(t."batchId", t."id") AS grp_key,
    MIN(t."date") AS mov_date,
    MIN(t."month") AS mov_month,
    (ARRAY_AGG(t."type" ORDER BY t."createdAt" ASC))[1] AS mov_type,
    (ARRAY_AGG(t."unitId" ORDER BY t."createdAt" ASC))[1] AS mov_unit_id,
    (ARRAY_AGG(t."sectorId" ORDER BY t."createdAt" ASC))[1] AS mov_sector_id,
    (ARRAY_AGG(t."userId" ORDER BY t."createdAt" ASC))[1] AS mov_user_id,
    MIN(t."createdAt") AS mov_created_at
  FROM "transactions" t
  WHERE t."movementId" IS NULL
  GROUP BY COALESCE(t."batchId", t."id")
),
numbered_groups AS (
  SELECT
    g.*,
    gen_random_uuid()::text AS new_movement_id,
    ROW_NUMBER() OVER (
      PARTITION BY g.mov_type, EXTRACT(YEAR FROM g.mov_date)
      ORDER BY g.mov_date ASC, g.mov_created_at ASC, g.grp_key ASC
    ) AS seq_num
  FROM grouped_tx g
),
inserted_movements AS (
  INSERT INTO "stock_movements" (
    "id",
    "code",
    "type",
    "operationKind",
    "date",
    "month",
    "unitId",
    "sectorId",
    "operatorUserId",
    "receiptStatus",
    "notes",
    "createdAt",
    "updatedAt"
  )
  SELECT
    ng.new_movement_id,
    CONCAT(
      CASE WHEN ng.mov_type = 'ENTRY' THEN 'ENT' ELSE 'SAI' END,
      '-',
      EXTRACT(YEAR FROM ng.mov_date)::integer::text,
      '-',
      LPAD(ng.seq_num::text, 4, '0')
    ),
    ng.mov_type,
    CASE
      WHEN ng.mov_type = 'ENTRY' THEN 'ENTRY_MANUAL'::"StockOperationKind"
      ELSE 'EXIT_INTERNAL'::"StockOperationKind"
    END,
    ng.mov_date,
    ng.mov_month,
    ng.mov_unit_id,
    ng.mov_sector_id,
    ng.mov_user_id,
    'CONFIRMED'::"StockReceiptStatus",
    NULL,
    ng.mov_created_at,
    CURRENT_TIMESTAMP
  FROM numbered_groups ng
  ON CONFLICT ("code") DO NOTHING
  RETURNING "id"
)
UPDATE "transactions" t
SET "movementId" = ng.new_movement_id
FROM numbered_groups ng
WHERE t."movementId" IS NULL
  AND COALESCE(t."batchId", t."id") = ng.grp_key
  AND EXISTS (SELECT 1 FROM "stock_movements" sm WHERE sm."id" = ng.new_movement_id);
