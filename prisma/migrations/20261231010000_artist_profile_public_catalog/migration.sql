-- Additive public catalog fields. Existing ArtistProfile rows stay unpublished.
-- publicSlug remains null until the owner explicitly publishes.

ALTER TABLE "ArtistProfile" ADD COLUMN "publicSlug" TEXT;
ALTER TABLE "ArtistProfile" ADD COLUMN "published" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "ArtistProfile" ADD COLUMN "publishedAt" TIMESTAMP(3);

CREATE UNIQUE INDEX "ArtistProfile_publicSlug_key" ON "ArtistProfile"("publicSlug");
