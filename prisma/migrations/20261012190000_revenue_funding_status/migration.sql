-- Additive. Historical EconomicRevenue rows stay NULL.
-- NULL is not verified and must not be backfilled.

ALTER TABLE "EconomicRevenue" ADD COLUMN "fundingStatus" TEXT;
