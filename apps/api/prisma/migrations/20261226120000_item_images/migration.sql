-- Item images (1:1 binary storage for parent items, served via cacheable endpoint)
-- 100% Idempotent migration safe for production VPS deploys

CREATE TABLE IF NOT EXISTS "item_images" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "mimeType" TEXT NOT NULL,
    "data" BYTEA NOT NULL,
    "sizeBytes" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "item_images_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "item_images_itemId_key"
  ON "item_images"("itemId");

DO $$ BEGIN
  ALTER TABLE "item_images"
    ADD CONSTRAINT "item_images_itemId_fkey"
    FOREIGN KEY ("itemId") REFERENCES "items"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
