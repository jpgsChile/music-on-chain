-- Additive Week 2 evidence review. Existing missions stay on the legacy statement template.
-- Remote environments stay pending review; this migration is for local/test rehearsal.

ALTER TABLE "Mission" ADD COLUMN "evidenceTemplate" TEXT NOT NULL DEFAULT 'legacy-statement';

ALTER TABLE "EvidenceRecord" ADD COLUMN "campaignId" TEXT;
ALTER TABLE "EvidenceRecord" ADD COLUMN "canonicalUrl" TEXT;

ALTER TABLE "VerificationRecord" ADD COLUMN "reason" TEXT;

-- Preserve campaign scope for previously stored evidence without rewriting locators.
UPDATE "EvidenceRecord" AS evidence
SET "campaignId" = mission."campaignId"
FROM "MissionAssignment" AS assignment
JOIN "Mission" AS mission ON mission."id" = assignment."missionId"
WHERE evidence."assignmentId" = assignment."id"
  AND evidence."campaignId" IS NULL;

CREATE UNIQUE INDEX "EvidenceRecord_campaignId_canonicalUrl_key"
ON "EvidenceRecord"("campaignId", "canonicalUrl")
WHERE "canonicalUrl" IS NOT NULL;
