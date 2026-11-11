-- Restores the B1 non-unique lookup index. Does not delete release rows.

DROP INDEX IF EXISTS "MusicRelease_supersedesReleaseId_key";

CREATE INDEX IF NOT EXISTS "MusicRelease_supersedesReleaseId_idx"
  ON "MusicRelease"("supersedesReleaseId");
