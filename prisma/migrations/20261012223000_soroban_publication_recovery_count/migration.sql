-- Additive recovery budget for one publication intent.
-- Does not backfill economic rows and does not change fundingStatus.

ALTER TABLE "SorobanPublicationIntent" ADD COLUMN "recoveryCount" INTEGER NOT NULL DEFAULT 0;
