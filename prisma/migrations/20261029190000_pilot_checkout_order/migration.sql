-- Server-side checkout order for Base Sepolia preparation.
-- Does not write EconomicRevenue. Does not set funding=verified.
-- Reversible by down.sql in this directory. Do not apply to shared Supabase from this cycle.

CREATE TABLE "PilotCheckoutOrder" (
    "id" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "buyerActorRef" TEXT NOT NULL,
    "releaseId" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "tokenAddress" TEXT NOT NULL,
    "priceMinor" TEXT NOT NULL,
    "treasuryActorRef" TEXT NOT NULL,
    "snapshotHash" TEXT NOT NULL,
    "snapshotJson" TEXT NOT NULL,
    "participantsJson" TEXT NOT NULL,
    "orderIdHash" TEXT NOT NULL,
    "recipientsHash" TEXT NOT NULL,
    "policyVersion" INTEGER NOT NULL,
    "policyIdHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "checkoutStatus" TEXT NOT NULL,
    "authorizationStatus" TEXT NOT NULL,
    "executionStatus" TEXT NOT NULL,
    "finalityStatus" TEXT NOT NULL,
    "reconciliationStatus" TEXT NOT NULL,
    "accessStatus" TEXT NOT NULL,
    "version" INTEGER NOT NULL DEFAULT 0,
    "fundingVerified" BOOLEAN NOT NULL DEFAULT false,
    "accountingRecognized" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "PilotCheckoutOrder_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "PilotCheckoutOrder_funding_false" CHECK ("fundingVerified" = false),
    CONSTRAINT "PilotCheckoutOrder_accounting_false" CHECK ("accountingRecognized" = false)
);

CREATE UNIQUE INDEX "PilotCheckoutOrder_orderIdHash_key" ON "PilotCheckoutOrder"("orderIdHash");
CREATE UNIQUE INDEX "PilotCheckoutOrder_buyerActorRef_idempotencyKey_key"
  ON "PilotCheckoutOrder"("buyerActorRef", "idempotencyKey");
CREATE INDEX "PilotCheckoutOrder_releaseId_checkoutStatus_idx"
  ON "PilotCheckoutOrder"("releaseId", "checkoutStatus");
