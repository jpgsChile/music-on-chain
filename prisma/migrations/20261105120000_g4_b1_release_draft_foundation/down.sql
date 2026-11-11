-- Reverse of 20261105120000_g4_b1_release_draft_foundation.
-- Restores MusicRelease.status default to PUBLISHED (pre-B1). Does not rewrite row values.
-- Drops additive columns/FKs/indexes only.

ALTER TABLE "MusicTrack" DROP CONSTRAINT IF EXISTS "MusicTrack_previewMediaAssetId_fkey";
ALTER TABLE "MusicTrack" DROP CONSTRAINT IF EXISTS "MusicTrack_masterMediaAssetId_fkey";
DROP INDEX IF EXISTS "MusicTrack_previewMediaAssetId_idx";
DROP INDEX IF EXISTS "MusicTrack_masterMediaAssetId_idx";
ALTER TABLE "MusicTrack" DROP COLUMN IF EXISTS "previewMediaAssetId";
ALTER TABLE "MusicTrack" DROP COLUMN IF EXISTS "masterMediaAssetId";

DROP INDEX IF EXISTS "Participation_releaseId_actorRef_key";
ALTER TABLE "Participation" DROP COLUMN IF EXISTS "revenueShareBps";

ALTER TABLE "MusicRelease" DROP CONSTRAINT IF EXISTS "MusicRelease_supersedesReleaseId_fkey";
ALTER TABLE "MusicRelease" DROP CONSTRAINT IF EXISTS "MusicRelease_coverMediaAssetId_fkey";
ALTER TABLE "MusicRelease" DROP CONSTRAINT IF EXISTS "MusicRelease_artistProfileId_fkey";

DROP INDEX IF EXISTS "MusicRelease_actorRef_publishIdempotencyKey_key";
DROP INDEX IF EXISTS "MusicRelease_actorRef_draftIdempotencyKey_key";
DROP INDEX IF EXISTS "MusicRelease_supersedesReleaseId_idx";
DROP INDEX IF EXISTS "MusicRelease_status_idx";
DROP INDEX IF EXISTS "MusicRelease_artistProfileId_idx";

ALTER TABLE "MusicRelease" DROP COLUMN IF EXISTS "publishIdempotencyKey";
ALTER TABLE "MusicRelease" DROP COLUMN IF EXISTS "draftIdempotencyKey";
ALTER TABLE "MusicRelease" DROP COLUMN IF EXISTS "supersedesReleaseId";
ALTER TABLE "MusicRelease" DROP COLUMN IF EXISTS "version";
ALTER TABLE "MusicRelease" DROP COLUMN IF EXISTS "coverMediaAssetId";
ALTER TABLE "MusicRelease" DROP COLUMN IF EXISTS "artistProfileId";

ALTER TABLE "MusicRelease" ALTER COLUMN "status" SET DEFAULT 'PUBLISHED';
