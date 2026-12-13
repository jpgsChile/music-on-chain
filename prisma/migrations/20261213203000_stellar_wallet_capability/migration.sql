CREATE TABLE "StellarWalletCapability" (
    "id" TEXT NOT NULL,
    "actorRef" TEXT NOT NULL,
    "network" TEXT NOT NULL,
    "publicAddress" TEXT,
    "ownershipStatus" TEXT NOT NULL DEFAULT 'UNVERIFIED',
    "providerAssociation" TEXT NOT NULL DEFAULT 'NONE',
    "challengeMessage" TEXT,
    "challengeExpiresAt" TIMESTAMP(3),
    "ownershipVerifiedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "StellarWalletCapability_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "StellarWalletCapability_actorRef_network_key" ON "StellarWalletCapability"("actorRef", "network");

CREATE UNIQUE INDEX "StellarWalletCapability_network_publicAddress_key" ON "StellarWalletCapability"("network", "publicAddress");

ALTER TABLE "StellarWalletCapability" ADD CONSTRAINT "StellarWalletCapability_actorRef_fkey" FOREIGN KEY ("actorRef") REFERENCES "Actor"("actorRef") ON DELETE CASCADE ON UPDATE CASCADE;
