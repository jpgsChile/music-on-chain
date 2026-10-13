-- Versioned rights claims, consents, agreements, evidence, and disputes.
-- Additive. DomainRight is unchanged. legalTitle cannot be true.
-- A dispute cannot carry a settlement effect.

CREATE TABLE "RightsClaim" (
  "id" TEXT NOT NULL,
  "actorRef" TEXT NOT NULL,
  "objectKind" TEXT NOT NULL,
  "objectId" TEXT NOT NULL,
  "kind" TEXT NOT NULL,
  "statement" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "state" TEXT NOT NULL,
  "versionHash" TEXT NOT NULL,
  "legalTitle" BOOLEAN NOT NULL DEFAULT false,
  "supersedesId" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RightsClaim_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RightsClaim_legal_title_false" CHECK ("legalTitle" = false)
);

CREATE UNIQUE INDEX "RightsClaim_actorRef_objectKind_objectId_kind_version_key"
  ON "RightsClaim"("actorRef", "objectKind", "objectId", "kind", "version");
CREATE INDEX "RightsClaim_objectKind_objectId_idx" ON "RightsClaim"("objectKind", "objectId");
CREATE INDEX "RightsClaim_supersedesId_idx" ON "RightsClaim"("supersedesId");

CREATE TABLE "RightsClaimParty" (
  "id" TEXT NOT NULL,
  "claimId" TEXT NOT NULL,
  "actorRef" TEXT NOT NULL,
  CONSTRAINT "RightsClaimParty_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RightsClaimParty_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "RightsClaim"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RightsClaimParty_claimId_actorRef_key" ON "RightsClaimParty"("claimId", "actorRef");

CREATE TABLE "RightsConsent" (
  "id" TEXT NOT NULL,
  "claimId" TEXT NOT NULL,
  "actorRef" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RightsConsent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RightsConsent_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "RightsClaim"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "RightsConsent_claimId_actorRef_key" ON "RightsConsent"("claimId", "actorRef");
CREATE UNIQUE INDEX "RightsConsent_actorRef_payloadHash_key" ON "RightsConsent"("actorRef", "payloadHash");

CREATE TABLE "RightsAgreement" (
  "id" TEXT NOT NULL,
  "versionHash" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "legalTitle" BOOLEAN NOT NULL DEFAULT false,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RightsAgreement_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RightsAgreement_legal_title_false" CHECK ("legalTitle" = false)
);

CREATE INDEX "RightsAgreement_versionHash_idx" ON "RightsAgreement"("versionHash");

CREATE TABLE "RightsAgreementClaim" (
  "agreementId" TEXT NOT NULL,
  "claimId" TEXT NOT NULL,
  CONSTRAINT "RightsAgreementClaim_pkey" PRIMARY KEY ("agreementId", "claimId"),
  CONSTRAINT "RightsAgreementClaim_agreementId_fkey" FOREIGN KEY ("agreementId") REFERENCES "RightsAgreement"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RightsAgreementClaim_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "RightsClaim"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE TABLE "RightsDispute" (
  "id" TEXT NOT NULL,
  "claimId" TEXT NOT NULL,
  "openedBy" TEXT NOT NULL,
  "objectKind" TEXT NOT NULL,
  "objectId" TEXT NOT NULL,
  "version" INTEGER NOT NULL,
  "reason" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "settlementEffect" TEXT NOT NULL DEFAULT 'NONE',
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RightsDispute_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RightsDispute_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "RightsClaim"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RightsDispute_no_settlement" CHECK ("settlementEffect" = 'NONE')
);

CREATE INDEX "RightsDispute_claimId_idx" ON "RightsDispute"("claimId");
CREATE INDEX "RightsDispute_openedBy_idx" ON "RightsDispute"("openedBy");

CREATE TABLE "RightsDisputeEvent" (
  "id" TEXT NOT NULL,
  "disputeId" TEXT NOT NULL,
  "fromState" TEXT,
  "toState" TEXT NOT NULL,
  "actorRef" TEXT NOT NULL,
  "authority" TEXT NOT NULL,
  "reason" TEXT NOT NULL,
  "occurredAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "RightsDisputeEvent_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RightsDisputeEvent_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "RightsDispute"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "RightsDisputeEvent_disputeId_occurredAt_idx" ON "RightsDisputeEvent"("disputeId", "occurredAt");

CREATE TABLE "RightsEvidence" (
  "id" TEXT NOT NULL,
  "claimId" TEXT,
  "disputeId" TEXT,
  "contentHash" TEXT NOT NULL,
  "locator" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RightsEvidence_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "RightsEvidence_claimId_fkey" FOREIGN KEY ("claimId") REFERENCES "RightsClaim"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "RightsEvidence_disputeId_fkey" FOREIGN KEY ("disputeId") REFERENCES "RightsDispute"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "RightsEvidence_claimId_idx" ON "RightsEvidence"("claimId");
CREATE INDEX "RightsEvidence_disputeId_idx" ON "RightsEvidence"("disputeId");
CREATE INDEX "RightsEvidence_contentHash_idx" ON "RightsEvidence"("contentHash");
