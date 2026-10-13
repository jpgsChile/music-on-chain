-- Additive outbox for Soroban evidence publication.
-- Historical redemptions stay without a row. This does not backfill them
-- and does not alter EconomicRevenue, entitlements, payments, or fundingStatus.

CREATE TABLE "SorobanPublicationIntent" (
    "id" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "contractId" TEXT NOT NULL,
    "redemptionId" TEXT NOT NULL,
    "revenueId" TEXT NOT NULL,
    "economicHash" TEXT NOT NULL,
    "distributionHash" TEXT NOT NULL,
    "payload" JSONB NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "nextAttemptAt" TIMESTAMP(3) NOT NULL,
    "lastError" TEXT,
    "transactionHash" TEXT,
    "leaseOwner" TEXT,
    "leaseUntil" TIMESTAMP(3),
    "version" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SorobanPublicationIntent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SorobanPublicationIntent_redemptionId_key" ON "SorobanPublicationIntent"("redemptionId");

CREATE INDEX "SorobanPublicationIntent_state_nextAttemptAt_idx" ON "SorobanPublicationIntent"("state", "nextAttemptAt");

ALTER TABLE "SorobanPublicationIntent" ADD CONSTRAINT "SorobanPublicationIntent_redemptionId_fkey" FOREIGN KEY ("redemptionId") REFERENCES "Redemption"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
