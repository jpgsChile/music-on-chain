-- D6-G4-B8A: at most one direct successor per MusicRelease.
-- Unique index on supersedesReleaseId. PostgreSQL stores many NULLs as distinct.
-- Replaces the non-unique lookup index from B1. Does not rewrite release rows.
-- Reversible via down.sql. DEV only in this cycle.

DROP INDEX IF EXISTS "MusicRelease_supersedesReleaseId_idx";

CREATE UNIQUE INDEX "MusicRelease_supersedesReleaseId_key"
  ON "MusicRelease"("supersedesReleaseId");
