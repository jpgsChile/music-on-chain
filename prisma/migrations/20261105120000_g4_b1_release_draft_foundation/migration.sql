-- D6-G4-B1: additive Release DRAFT foundation (MediaAsset FKs, profile, bps, idempotency, versioning).
-- Does NOT rewrite historical PUBLISHED rows. Default change applies to NEW inserts only.
-- Explicit application writers that set status='PUBLISHED' remain unchanged (residual until B2).
-- Reversible via down.sql. Do not apply to production from this cycle without CTO.

-- MusicRelease: profile + cover media + versioning + idempotency + default DRAFT
ALTER TABLE "MusicRelease" ADD COLUMN IF NOT EXISTS "artistProfileId" TEXT;
ALTER TABLE "MusicRelease" ADD COLUMN IF NOT EXISTS "coverMediaAssetId" TEXT;
ALTER TABLE "MusicRelease" ADD COLUMN IF NOT EXISTS "version" INTEGER NOT NULL DEFAULT 1;
ALTER TABLE "MusicRelease" ADD COLUMN IF NOT EXISTS "supersedesReleaseId" TEXT;
ALTER TABLE "MusicRelease" ADD COLUMN IF NOT EXISTS "draftIdempotencyKey" TEXT;
ALTER TABLE "MusicRelease" ADD COLUMN IF NOT EXISTS "publishIdempotencyKey" TEXT;

-- New inserts default to DRAFT. Existing rows keep their stored status value.
ALTER TABLE "MusicRelease" ALTER COLUMN "status" SET DEFAULT 'DRAFT';

CREATE INDEX IF NOT EXISTS "MusicRelease_artistProfileId_idx" ON "MusicRelease"("artistProfileId");
CREATE INDEX IF NOT EXISTS "MusicRelease_status_idx" ON "MusicRelease"("status");
CREATE INDEX IF NOT EXISTS "MusicRelease_supersedesReleaseId_idx" ON "MusicRelease"("supersedesReleaseId");

CREATE UNIQUE INDEX IF NOT EXISTS "MusicRelease_actorRef_draftIdempotencyKey_key"
  ON "MusicRelease"("actorRef", "draftIdempotencyKey");

CREATE UNIQUE INDEX IF NOT EXISTS "MusicRelease_actorRef_publishIdempotencyKey_key"
  ON "MusicRelease"("actorRef", "publishIdempotencyKey");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MusicRelease_artistProfileId_fkey'
  ) THEN
    ALTER TABLE "MusicRelease"
      ADD CONSTRAINT "MusicRelease_artistProfileId_fkey"
      FOREIGN KEY ("artistProfileId") REFERENCES "ArtistProfile"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MusicRelease_coverMediaAssetId_fkey'
  ) THEN
    ALTER TABLE "MusicRelease"
      ADD CONSTRAINT "MusicRelease_coverMediaAssetId_fkey"
      FOREIGN KEY ("coverMediaAssetId") REFERENCES "MediaAsset"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MusicRelease_supersedesReleaseId_fkey'
  ) THEN
    ALTER TABLE "MusicRelease"
      ADD CONSTRAINT "MusicRelease_supersedesReleaseId_fkey"
      FOREIGN KEY ("supersedesReleaseId") REFERENCES "MusicRelease"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- MusicTrack: MASTER / PREVIEW MediaAsset FKs (nullable; policy enforced in B2)
ALTER TABLE "MusicTrack" ADD COLUMN IF NOT EXISTS "masterMediaAssetId" TEXT;
ALTER TABLE "MusicTrack" ADD COLUMN IF NOT EXISTS "previewMediaAssetId" TEXT;

CREATE INDEX IF NOT EXISTS "MusicTrack_masterMediaAssetId_idx" ON "MusicTrack"("masterMediaAssetId");
CREATE INDEX IF NOT EXISTS "MusicTrack_previewMediaAssetId_idx" ON "MusicTrack"("previewMediaAssetId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MusicTrack_masterMediaAssetId_fkey'
  ) THEN
    ALTER TABLE "MusicTrack"
      ADD CONSTRAINT "MusicTrack_masterMediaAssetId_fkey"
      FOREIGN KEY ("masterMediaAssetId") REFERENCES "MediaAsset"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'MusicTrack_previewMediaAssetId_fkey'
  ) THEN
    ALTER TABLE "MusicTrack"
      ADD CONSTRAINT "MusicTrack_previewMediaAssetId_fkey"
      FOREIGN KEY ("previewMediaAssetId") REFERENCES "MediaAsset"("id")
      ON DELETE RESTRICT ON UPDATE CASCADE;
  END IF;
END $$;

-- Participation: additive bps + unique (releaseId, actorRef); NULL actorRef unconstrained (NULLS DISTINCT)
ALTER TABLE "Participation" ADD COLUMN IF NOT EXISTS "revenueShareBps" INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS "Participation_releaseId_actorRef_key"
  ON "Participation"("releaseId", "actorRef");
