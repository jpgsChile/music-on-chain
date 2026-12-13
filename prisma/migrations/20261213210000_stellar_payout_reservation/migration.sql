ALTER TABLE "RewardEntitlement" ADD COLUMN "reservedUnits" TEXT NOT NULL DEFAULT '0';

CREATE TABLE "StellarPayoutIntent" (
    "id" TEXT NOT NULL,
    "actorRef" TEXT NOT NULL,
    "rewardEntitlementId" TEXT NOT NULL,
    "walletCapabilityId" TEXT NOT NULL,
    "beneficiary" TEXT NOT NULL,
    "units" TEXT NOT NULL,
    "asset" TEXT NOT NULL,
    "scale" INTEGER NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "reservationState" TEXT NOT NULL DEFAULT 'RESERVED',
    "executionStatus" TEXT NOT NULL DEFAULT 'NOT_SUBMITTED',
    "reconciliationNote" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StellarPayoutIntent_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StellarPayoutIntent_actorRef_idempotencyKey_key" ON "StellarPayoutIntent"("actorRef", "idempotencyKey");

CREATE INDEX "StellarPayoutIntent_rewardEntitlementId_idx" ON "StellarPayoutIntent"("rewardEntitlementId");

CREATE INDEX "StellarPayoutIntent_actorRef_idx" ON "StellarPayoutIntent"("actorRef");

ALTER TABLE "StellarPayoutIntent" ADD CONSTRAINT "StellarPayoutIntent_rewardEntitlementId_fkey" FOREIGN KEY ("rewardEntitlementId") REFERENCES "RewardEntitlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "StellarPayoutIntent" ADD CONSTRAINT "StellarPayoutIntent_walletCapabilityId_fkey" FOREIGN KEY ("walletCapabilityId") REFERENCES "StellarWalletCapability"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
