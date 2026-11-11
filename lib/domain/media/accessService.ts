/**
 * MediaAccessService — issues short-lived PREVIEW read grants after AuthZ + policy.
 */

import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "@/lib/db";
import { MediaDomainError } from "./errors";
import { readGrantTtlSeconds } from "./limits";
import { evaluatePreviewPlaybackAccess } from "./playbackPolicy";
import type { MediaStoragePort, ReadGrant } from "./port";
import { findMediaAssetById, toMediaAssetRef } from "./repository";
import type { MediaAssetRef } from "./types";

export type PreviewPlaybackGrant = {
  mediaAssetId: string;
  expiresAt: string;
  url: string;
  contentType: string;
};

/**
 * Load asset for playback policy. Soft-deleted rows are treated as missing (uniform deny).
 * Non-deleted FAILED/PENDING/etc. are loaded so policy can deny uniformly as NOT_FOUND.
 */
export async function loadAssetForPlayback(
  mediaAssetId: string,
  client: PrismaClient = getPrisma(),
): Promise<MediaAssetRef | null> {
  const row = await client.mediaAsset.findUnique({ where: { id: mediaAssetId } });
  if (!row) return null;
  if (row.deletedAt) return null;
  return toMediaAssetRef(row);
}

/**
 * Issue a PREVIEW read grant. Caller must have completed requireProfileAdmin.
 * storageKey is taken only from Postgres — never from the client body.
 */
export async function issuePreviewReadGrant(input: {
  authorizedArtistProfileId: string;
  mediaAssetId: string;
  storage: MediaStoragePort;
  client?: PrismaClient;
  ttlSeconds?: number;
}): Promise<PreviewPlaybackGrant> {
  const client = input.client ?? getPrisma();
  const asset = await loadAssetForPlayback(input.mediaAssetId, client);
  const decision = evaluatePreviewPlaybackAccess({
    authorizedArtistProfileId: input.authorizedArtistProfileId,
    asset,
  });
  if (!decision.ok) {
    throw new MediaDomainError("MEDIA_NOT_FOUND", "Media not available", 404);
  }

  const ttl = input.ttlSeconds ?? readGrantTtlSeconds();
  if (!Number.isFinite(ttl) || ttl <= 0 || ttl > 300) {
    throw new MediaDomainError("MEDIA_INTENT_INVALID", "Invalid read grant TTL", 400);
  }

  const grant: ReadGrant = await input.storage.createReadGrant(
    decision.asset.storageKey,
    ttl,
    { contentType: decision.asset.contentType },
  );

  return {
    mediaAssetId: decision.asset.id,
    expiresAt: grant.expiresAt,
    url: grant.url,
    contentType: grant.contentType || decision.asset.contentType,
  };
}

/** Re-export find for callers that only need READY rows via existing helper. */
export { findMediaAssetById };
