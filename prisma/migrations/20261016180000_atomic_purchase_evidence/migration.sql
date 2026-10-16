-- Isolated atomic-purchase evidence for PAY-002D. Local artifact only until CTO authorizes shared migrate.
-- Does not write EconomicRevenue.
-- executionValidatedAt is local execution validation, not funding=verified.
-- accountingRecognitionStatus stays NONE/PREVIEW_ONLY/BLOCKED in this cut.

CREATE TABLE "AtomicPurchaseEvidence" (
    "id" TEXT NOT NULL,
    "purchaseOrderRef" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "contractAddress" TEXT NOT NULL,
    "transactionHash" TEXT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "blockNumber" TEXT NOT NULL,
    "blockHash" TEXT NOT NULL,
    "evidenceStatus" TEXT NOT NULL,
    "finalityStatus" TEXT NOT NULL,
    "verificationVersion" TEXT NOT NULL,
    "snapshotHash" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "canonicalEvidenceHash" TEXT NOT NULL,
    "payer" TEXT NOT NULL,
    "token" TEXT NOT NULL,
    "grossAmount" TEXT NOT NULL,
    "recipientsHash" TEXT NOT NULL,
    "policyVersion" INTEGER NOT NULL,
    "policyIdHash" TEXT NOT NULL,
    "normalizedJson" TEXT,
    "failureReason" TEXT,
    "observedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "executionValidatedAt" TIMESTAMP(3),
    "accountingRecognitionStatus" TEXT NOT NULL DEFAULT 'NONE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "AtomicPurchaseEvidence_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "AtomicPurchaseEvidence_chainId_transactionHash_logIndex_key"
  ON "AtomicPurchaseEvidence"("chainId", "transactionHash", "logIndex");

CREATE INDEX "AtomicPurchaseEvidence_purchaseOrderRef_idx" ON "AtomicPurchaseEvidence"("purchaseOrderRef");
CREATE INDEX "AtomicPurchaseEvidence_orderId_idx" ON "AtomicPurchaseEvidence"("orderId");
CREATE INDEX "AtomicPurchaseEvidence_evidenceStatus_finalityStatus_idx"
  ON "AtomicPurchaseEvidence"("evidenceStatus", "finalityStatus");

CREATE TABLE "AtomicPurchaseEvidenceAttempt" (
    "id" TEXT NOT NULL,
    "evidenceId" TEXT,
    "purchaseOrderRef" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "transactionHash" TEXT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "blockHash" TEXT NOT NULL,
    "payloadHash" TEXT NOT NULL,
    "resultStatus" TEXT NOT NULL,
    "reasonCode" TEXT NOT NULL,
    "verificationVersion" TEXT NOT NULL,
    "detailJson" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AtomicPurchaseEvidenceAttempt_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "AtomicPurchaseEvidenceAttempt_chainId_transactionHash_logIndex_idx"
  ON "AtomicPurchaseEvidenceAttempt"("chainId", "transactionHash", "logIndex");
CREATE INDEX "AtomicPurchaseEvidenceAttempt_purchaseOrderRef_idx"
  ON "AtomicPurchaseEvidenceAttempt"("purchaseOrderRef");
CREATE INDEX "AtomicPurchaseEvidenceAttempt_evidenceId_idx"
  ON "AtomicPurchaseEvidenceAttempt"("evidenceId");

ALTER TABLE "AtomicPurchaseEvidenceAttempt"
  ADD CONSTRAINT "AtomicPurchaseEvidenceAttempt_evidenceId_fkey"
  FOREIGN KEY ("evidenceId") REFERENCES "AtomicPurchaseEvidence"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "AtomicPurchaseOrderBinding" (
    "purchaseOrderRef" TEXT NOT NULL,
    "evidenceId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "chainId" INTEGER NOT NULL,
    "transactionHash" TEXT NOT NULL,
    "logIndex" INTEGER NOT NULL,
    "boundAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AtomicPurchaseOrderBinding_pkey" PRIMARY KEY ("purchaseOrderRef")
);

CREATE UNIQUE INDEX "AtomicPurchaseOrderBinding_evidenceId_key" ON "AtomicPurchaseOrderBinding"("evidenceId");
CREATE UNIQUE INDEX "AtomicPurchaseOrderBinding_orderId_key" ON "AtomicPurchaseOrderBinding"("orderId");
CREATE UNIQUE INDEX "AtomicPurchaseOrderBinding_chainId_transactionHash_logIndex_key"
  ON "AtomicPurchaseOrderBinding"("chainId", "transactionHash", "logIndex");

ALTER TABLE "AtomicPurchaseOrderBinding"
  ADD CONSTRAINT "AtomicPurchaseOrderBinding_evidenceId_fkey"
  FOREIGN KEY ("evidenceId") REFERENCES "AtomicPurchaseEvidence"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;
