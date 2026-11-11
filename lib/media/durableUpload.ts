/**
 * Browser helper for D6-G2 durable upload (intent → PUT → complete).
 * Keeps blob: URLs local-only for UI preview — never as durable refs.
 */

export type DurableUploadResult = {
  mediaAssetId: string;
  uploadStatus: string;
  verifiedSha256: string | null;
};

async function sha256HexOfFile(file: File): Promise<string> {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * Upload a File to private object storage via server intent + presigned PUT + complete.
 * Requires an authenticated Actor session cookie and ArtistProfile admin rights.
 */
export async function uploadDurableMedia(input: {
  artistProfileId: string;
  mediaKind: "MASTER" | "PREVIEW" | "COVER";
  file: File;
  idempotencyKey?: string;
}): Promise<DurableUploadResult> {
  const sha256Hex = await sha256HexOfFile(input.file);

  const intentRes = await fetch("/api/media/upload/intent", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      artistProfileId: input.artistProfileId,
      mediaKind: input.mediaKind,
      contentType: input.file.type || "application/octet-stream",
      sizeBytes: input.file.size,
      sha256Hex,
      idempotencyKey: input.idempotencyKey,
    }),
  });
  const intentJson = (await intentRes.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    mediaAssetId?: string;
    grant?: {
      transport: { mode: string; url: string; headers: Record<string, string> };
    };
  } | null;

  if (!intentRes.ok || !intentJson?.ok || !intentJson.mediaAssetId || !intentJson.grant) {
    throw new Error(intentJson?.error ?? "MEDIA_INTENT_FAILED");
  }

  const { transport } = intentJson.grant;
  if (transport.mode !== "presigned_put") {
    throw new Error("MEDIA_TRANSPORT_UNSUPPORTED");
  }

  const putHeaders = new Headers(transport.headers ?? {});
  const putRes = await fetch(transport.url, {
    method: "PUT",
    headers: putHeaders,
    body: input.file,
  });
  if (!putRes.ok) {
    throw new Error("MEDIA_PUT_FAILED");
  }

  const completeRes = await fetch("/api/media/upload/complete", {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      artistProfileId: input.artistProfileId,
      mediaAssetId: intentJson.mediaAssetId,
    }),
  });
  const completeJson = (await completeRes.json().catch(() => null)) as {
    ok?: boolean;
    error?: string;
    mediaAssetId?: string;
    uploadStatus?: string;
    verifiedSha256?: string | null;
  } | null;

  if (!completeRes.ok || !completeJson?.ok || !completeJson.mediaAssetId) {
    throw new Error(completeJson?.error ?? "MEDIA_COMPLETE_FAILED");
  }

  return {
    mediaAssetId: completeJson.mediaAssetId,
    uploadStatus: completeJson.uploadStatus ?? "READY",
    verifiedSha256: completeJson.verifiedSha256 ?? null,
  };
}
