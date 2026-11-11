-- Reverse of 20261101230000_media_asset. Drops MediaAsset only.

ALTER TABLE "MediaAsset" DROP CONSTRAINT IF EXISTS "MediaAsset_supersedesAssetId_fkey";
ALTER TABLE "MediaAsset" DROP CONSTRAINT IF EXISTS "MediaAsset_createdByActorRef_fkey";
ALTER TABLE "MediaAsset" DROP CONSTRAINT IF EXISTS "MediaAsset_artistProfileId_fkey";
DROP TABLE IF EXISTS "MediaAsset";
