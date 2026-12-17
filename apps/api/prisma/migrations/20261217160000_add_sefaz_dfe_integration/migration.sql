-- SEFAZ DF-e Integration (Certificado Digital A1 + Caixa de Entrada NF-e)
-- 100% Idempotent migration safe for production VPS deploys

DO $$ BEGIN
  CREATE TYPE "SefazEnvironment" AS ENUM ('PRODUCTION', 'HOMOLOGATION');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "SefazDocumentSchemaType" AS ENUM ('RES_NFE', 'PROC_NFE');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "SefazNfeSituation" AS ENUM ('AUTHORIZED', 'CANCELLED', 'DENIED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "SefazManifestationStatus" AS ENUM ('NONE', 'SCIENCE_SENT', 'CONFIRMED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "SefazInboxStatus" AS ENUM ('PENDING_XML', 'READY_TO_IMPORT', 'IMPORTED', 'DISCARDED', 'CANCELLED');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  CREATE TYPE "SefazSyncTrigger" AS ENUM ('AUTO', 'MANUAL');
EXCEPTION WHEN duplicate_object THEN null;
END $$;

CREATE TABLE IF NOT EXISTS "fiscal_certificates" (
    "id" TEXT NOT NULL,
    "cnpj" TEXT NOT NULL,
    "label" TEXT,
    "companyName" TEXT NOT NULL,
    "ufCode" TEXT NOT NULL DEFAULT '14',
    "environment" "SefazEnvironment" NOT NULL DEFAULT 'PRODUCTION',
    "defaultUnitId" TEXT,
    "encryptedPfx" TEXT NOT NULL,
    "encryptedPassword" TEXT NOT NULL,
    "encryptionIv" TEXT NOT NULL,
    "encryptionAuthTag" TEXT NOT NULL,
    "serialNumber" TEXT,
    "issuer" TEXT,
    "validFrom" TIMESTAMP(3) NOT NULL,
    "validUntil" TIMESTAMP(3) NOT NULL,
    "lastNsu" TEXT NOT NULL DEFAULT '000000000000000',
    "maxNsu" TEXT,
    "lastSyncAt" TIMESTAMP(3),
    "nextAllowedSyncAt" TIMESTAMP(3),
    "lastSyncStatus" TEXT,
    "lastSyncMessage" TEXT,
    "autoSyncEnabled" BOOLEAN NOT NULL DEFAULT false,
    "syncIntervalMinutes" INTEGER NOT NULL DEFAULT 180,
    "autoManifestScience" BOOLEAN NOT NULL DEFAULT false,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "fiscal_certificates_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "sefaz_inbox_documents" (
    "id" TEXT NOT NULL,
    "certificateId" TEXT NOT NULL,
    "accessKey" TEXT NOT NULL,
    "nsu" TEXT,
    "schemaType" "SefazDocumentSchemaType" NOT NULL DEFAULT 'RES_NFE',
    "invoiceNumber" TEXT,
    "series" TEXT,
    "issuedAt" TIMESTAMP(3),
    "supplierCnpj" TEXT NOT NULL,
    "supplierName" TEXT NOT NULL,
    "totalValue" DOUBLE PRECISION NOT NULL DEFAULT 0,
    "nfeSituation" "SefazNfeSituation" NOT NULL DEFAULT 'AUTHORIZED',
    "manifestationStatus" "SefazManifestationStatus" NOT NULL DEFAULT 'NONE',
    "inboxStatus" "SefazInboxStatus" NOT NULL DEFAULT 'PENDING_XML',
    "xmlContent" TEXT,
    "discardReason" TEXT,
    "discardedByUserId" TEXT,
    "discardedAt" TIMESTAMP(3),
    "importedMovementId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "sefaz_inbox_documents_pkey" PRIMARY KEY ("id")
);

CREATE TABLE IF NOT EXISTS "sefaz_sync_logs" (
    "id" TEXT NOT NULL,
    "certificateId" TEXT NOT NULL,
    "triggeredBy" "SefazSyncTrigger" NOT NULL DEFAULT 'MANUAL',
    "cStat" TEXT NOT NULL,
    "xMotivo" TEXT NOT NULL,
    "ultNsu" TEXT,
    "maxNsu" TEXT,
    "documentsProcessed" INTEGER NOT NULL DEFAULT 0,
    "newInvoicesCount" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sefaz_sync_logs_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "fiscal_certificates_cnpj_key" ON "fiscal_certificates"("cnpj");
CREATE INDEX IF NOT EXISTS "fiscal_certificates_active_autoSyncEnabled_nextAllowedSyncAt_idx" ON "fiscal_certificates"("active", "autoSyncEnabled", "nextAllowedSyncAt");

CREATE UNIQUE INDEX IF NOT EXISTS "sefaz_inbox_documents_accessKey_key" ON "sefaz_inbox_documents"("accessKey");
CREATE UNIQUE INDEX IF NOT EXISTS "sefaz_inbox_documents_importedMovementId_key" ON "sefaz_inbox_documents"("importedMovementId");
CREATE INDEX IF NOT EXISTS "sefaz_inbox_documents_certificateId_inboxStatus_issuedAt_idx" ON "sefaz_inbox_documents"("certificateId", "inboxStatus", "issuedAt" DESC);
CREATE INDEX IF NOT EXISTS "sefaz_inbox_documents_inboxStatus_createdAt_idx" ON "sefaz_inbox_documents"("inboxStatus", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "sefaz_inbox_documents_supplierCnpj_idx" ON "sefaz_inbox_documents"("supplierCnpj");

CREATE INDEX IF NOT EXISTS "sefaz_sync_logs_certificateId_createdAt_idx" ON "sefaz_sync_logs"("certificateId", "createdAt" DESC);

DO $$ BEGIN
  ALTER TABLE "fiscal_certificates"
    ADD CONSTRAINT "fiscal_certificates_defaultUnitId_fkey"
    FOREIGN KEY ("defaultUnitId") REFERENCES "units"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "sefaz_inbox_documents"
    ADD CONSTRAINT "sefaz_inbox_documents_certificateId_fkey"
    FOREIGN KEY ("certificateId") REFERENCES "fiscal_certificates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "sefaz_inbox_documents"
    ADD CONSTRAINT "sefaz_inbox_documents_discardedByUserId_fkey"
    FOREIGN KEY ("discardedByUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "sefaz_inbox_documents"
    ADD CONSTRAINT "sefaz_inbox_documents_importedMovementId_fkey"
    FOREIGN KEY ("importedMovementId") REFERENCES "stock_movements"("id") ON DELETE SET NULL ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;

DO $$ BEGIN
  ALTER TABLE "sefaz_sync_logs"
    ADD CONSTRAINT "sefaz_sync_logs_certificateId_fkey"
    FOREIGN KEY ("certificateId") REFERENCES "fiscal_certificates"("id") ON DELETE CASCADE ON UPDATE CASCADE;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
