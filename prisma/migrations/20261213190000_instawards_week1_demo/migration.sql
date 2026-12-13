CREATE TABLE "InstawardsDemoWallet" (
    "actorRef" TEXT NOT NULL,
    "publicAddress" TEXT NOT NULL,
    "verifiedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "InstawardsDemoWallet_pkey" PRIMARY KEY ("actorRef"),
    CONSTRAINT "InstawardsDemoWallet_actorRef_fkey" FOREIGN KEY ("actorRef") REFERENCES "Actor"("actorRef") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "InstawardsDemoWallet_publicAddress_key" ON "InstawardsDemoWallet"("publicAddress");

CREATE TABLE "InstawardsDemoClaim" (
    "id" TEXT NOT NULL,
    "rewardEntitlementId" TEXT NOT NULL,
    "beneficiary" TEXT NOT NULL,
    "amountMinor" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "InstawardsDemoClaim_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "InstawardsDemoClaim_rewardEntitlementId_fkey" FOREIGN KEY ("rewardEntitlementId") REFERENCES "RewardEntitlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "InstawardsDemoClaim_rewardEntitlementId_key" ON "InstawardsDemoClaim"("rewardEntitlementId");
