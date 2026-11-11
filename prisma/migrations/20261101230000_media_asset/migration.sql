-- D6-G2: additive MediaAsset for private R2 uploads.
-- Does not alter MusicRelease defaults or existing rows.
-- Reversible via down.sql. Do not apply to production from this cycle without CTO.

CREATE TABLE "MediaAsset" (
    "id" TEXT NOT NULL,
    "artistProfileId" TEXT NOT NULL,
    "createdByActorRef" TEXT NOT NULL,
    "storageProvider" TEXT NOT NULL DEFAULT 'R2',
    "storageKey" TEXT NOT NULL,
    "mediaKind" TEXT NOT NULL,
    "contentType" TEXT NOT NULL,
    "sizeBytes" BIGINT NOT NULL,
    "declaredSha256" TEXT NOT NULL,
    "verifiedSha256" TEXT,
    "uploadStatus" TEXT NOT NULL DEFAULT 'PENDING',
    "version" INTEGER NOT NULL DEFAULT 1,
    "supersedesAssetId" TEXT,
    "idempotencyKey" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "deletedAt" TIMESTAMP(3),

    CONSTRAINT "MediaAsset_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "MediaAsset_storageProvider_storageKey_key"
  ON "MediaAsset"("storageProvider", "storageKey");

CREATE UNIQUE INDEX "MediaAsset_artistProfileId_createdByActorRef_idempotencyKey_key"
  ON "MediaAsset"("artistProfileId", "createdByActorRef", "idempotencyKey");

CREATE INDEX "MediaAsset_artistProfileId_uploadStatus_idx"
  ON "MediaAsset"("artistProfileId", "uploadStatus");

CREATE INDEX "MediaAsset_createdByActorRef_idx"
  ON "MediaAsset"("createdByActorRef");

ALTER TABLE "MediaAsset"
  ADD CONSTRAINT "MediaAsset_artistProfileId_fkey"
  FOREIGN KEY ("artistProfileId") REFERENCES "ArtistProfile"("id")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "MediaAsset"
  ADD CONSTRAINT "MediaAsset_createdByActorRef_fkey"
  FOREIGN KEY ("createdByActorRef") REFERENCES "Actor"("actorRef")
  ON DELETE RESTRICT ON UPDATE CASCADE;

ALTER TABLE "MediaAsset"
  ADD CONSTRAINT "MediaAsset_supersedesAssetId_fkey"
  FOREIGN KEY ("supersedesAssetId") REFERENCES "MediaAsset"("id")
  ON DELETE SET NULL ON UPDATE CASCADE;
