/**
 * D6-G3 controlled PREVIEW playback policy.
 * Pure evaluation — AuthZ (session + requireProfileAdmin) must already have passed.
 */

import type { MediaAssetRef } from "./types";

export type PlaybackPolicyDenial = {
  ok: false;
  /** Uniform code — does not distinguish missing vs wrong-kind vs cross-profile. */
  code: "MEDIA_NOT_FOUND";
};

export type PlaybackPolicyAllow = {
  ok: true;
  asset: MediaAssetRef;
};

export type PlaybackPolicyDecision = PlaybackPolicyAllow | PlaybackPolicyDenial;

/**
 * Allow only READY PREVIEW owned by the authorized ArtistProfile.
 * Deny MASTER/COVER, non-READY, deleted, cross-profile, and missing with one code.
 */
export function evaluatePreviewPlaybackAccess(input: {
  /** Profile id already authorized via requireProfileAdmin. */
  authorizedArtistProfileId: string;
  asset: MediaAssetRef | null;
}): PlaybackPolicyDecision {
  const profileId = input.authorizedArtistProfileId?.trim();
  const asset = input.asset;
  if (!profileId || !asset) {
    return { ok: false, code: "MEDIA_NOT_FOUND" };
  }
  if (asset.deletedAt) {
    return { ok: false, code: "MEDIA_NOT_FOUND" };
  }
  if (asset.artistProfileId !== profileId) {
    return { ok: false, code: "MEDIA_NOT_FOUND" };
  }
  if (asset.uploadStatus !== "READY") {
    return { ok: false, code: "MEDIA_NOT_FOUND" };
  }
  if (asset.mediaKind !== "PREVIEW") {
    return { ok: false, code: "MEDIA_NOT_FOUND" };
  }
  return { ok: true, asset };
}
