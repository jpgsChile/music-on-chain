/**
 * Browser helper for D6-G3 controlled PREVIEW playback.
 * Fetches a short-lived grant; never persists the signed URL.
 */

export type PreviewPlaybackGrantClient = {
  url: string;
  expiresAt: string;
  contentType: string;
};

export async function fetchPreviewPlaybackGrant(input: {
  artistProfileId: string;
  mediaAssetId: string;
}): Promise<PreviewPlaybackGrantClient> {
  const res = await fetch("/api/media/playback/grant", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      artistProfileId: input.artistProfileId,
      mediaAssetId: input.mediaAssetId,
    }),
  });
  const json = (await res.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    url?: string;
    expiresAt?: string;
    contentType?: string;
  } | null;

  if (!res.ok || !json?.ok || !json.url || !json.expiresAt || !json.contentType) {
    throw new Error(json?.error ?? "MEDIA_PLAYBACK_GRANT_FAILED");
  }

  return {
    url: json.url,
    expiresAt: json.expiresAt,
    contentType: json.contentType,
  };
}

/** Renew only when the grant is within skewMs of expiry (default 5s). */
export function grantNeedsRenewal(expiresAt: string, now = Date.now(), skewMs = 5_000): boolean {
  const exp = Date.parse(expiresAt);
  if (!Number.isFinite(exp)) return true;
  return exp - now <= skewMs;
}
