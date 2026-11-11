-- D6-G4-B5: additive ParticipationConsentRecord for verifiable publish consent (D-G4-03).
-- Does not rewrite historical ParticipationInvite / RightsConsent rows.
-- Reversible via down.sql. DEV only in this cycle.

CREATE TABLE IF NOT EXISTS "ParticipationConsentRecord" (
  "id" TEXT NOT NULL,
  "participationId" TEXT NOT NULL,
  "releaseId" TEXT NOT NULL,
  "releaseVersion" INTEGER NOT NULL,
  "actorRef" TEXT NOT NULL,
  "payloadHash" TEXT NOT NULL,
  "consentVersion" TEXT NOT NULL,
  "consentPurpose" TEXT NOT NULL,
  "statementId" TEXT NOT NULL,
  "source" TEXT NOT NULL,
  "acceptedAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "ParticipationConsentRecord_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "ParticipationConsentRecord_participationId_actorRef_payloadHash_key"
  ON "ParticipationConsentRecord"("participationId", "actorRef", "payloadHash");

CREATE INDEX IF NOT EXISTS "ParticipationConsentRecord_releaseId_idx"
  ON "ParticipationConsentRecord"("releaseId");

CREATE INDEX IF NOT EXISTS "ParticipationConsentRecord_actorRef_idx"
  ON "ParticipationConsentRecord"("actorRef");

CREATE INDEX IF NOT EXISTS "ParticipationConsentRecord_participationId_idx"
  ON "ParticipationConsentRecord"("participationId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'ParticipationConsentRecord_participationId_fkey'
  ) THEN
    ALTER TABLE "ParticipationConsentRecord"
      ADD CONSTRAINT "ParticipationConsentRecord_participationId_fkey"
      FOREIGN KEY ("participationId") REFERENCES "Participation"("id")
      ON DELETE CASCADE ON UPDATE CASCADE;
  END IF;
END $$;
