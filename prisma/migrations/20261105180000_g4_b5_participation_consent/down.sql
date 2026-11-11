-- Rollback D6-G4-B5 ParticipationConsentRecord (additive table drop).

ALTER TABLE "ParticipationConsentRecord" DROP CONSTRAINT IF EXISTS "ParticipationConsentRecord_participationId_fkey";
DROP INDEX IF EXISTS "ParticipationConsentRecord_participationId_idx";
DROP INDEX IF EXISTS "ParticipationConsentRecord_actorRef_idx";
DROP INDEX IF EXISTS "ParticipationConsentRecord_releaseId_idx";
DROP INDEX IF EXISTS "ParticipationConsentRecord_participationId_actorRef_payloadHash_key";
DROP TABLE IF EXISTS "ParticipationConsentRecord";
