import { describe, expect, it } from "vitest";
import { evaluatePreviewPlaybackAccess } from "./playbackPolicy";
import type { MediaAssetRef } from "./types";

function asset(partial: Partial<MediaAssetRef> & Pick<MediaAssetRef, "id" | "mediaKind" | "uploadStatus">): MediaAssetRef {
  return {
    artistProfileId: "profile-a",
    createdByActorRef: "actor-a",
    storageProvider: "R2",
    storageKey: "profiles/profile-a/PREVIEW/x/v1/ab",
    contentType: "audio/mpeg",
    sizeBytes: 10,
    declaredSha256: "a".repeat(64),
    verifiedSha256: "a".repeat(64),
    version: 1,
    supersedesAssetId: null,
    idempotencyKey: null,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
    deletedAt: null,
    ...partial,
  };
}

describe("evaluatePreviewPlaybackAccess — G3", () => {
  it("allows READY PREVIEW for owning profile", () => {
    const d = evaluatePreviewPlaybackAccess({
      authorizedArtistProfileId: "profile-a",
      asset: asset({ id: "m1", mediaKind: "PREVIEW", uploadStatus: "READY" }),
    });
    expect(d.ok).toBe(true);
  });

  it("denies MASTER, COVER, non-READY, deleted, cross-profile, missing uniformly", () => {
    const cases = [
      null,
      asset({ id: "m", mediaKind: "MASTER", uploadStatus: "READY" }),
      asset({ id: "m", mediaKind: "COVER", uploadStatus: "READY" }),
      asset({ id: "m", mediaKind: "PREVIEW", uploadStatus: "PENDING" }),
      asset({ id: "m", mediaKind: "PREVIEW", uploadStatus: "FAILED" }),
      asset({ id: "m", mediaKind: "PREVIEW", uploadStatus: "UPLOADED" }),
      asset({ id: "m", mediaKind: "PREVIEW", uploadStatus: "VERIFYING" }),
      asset({
        id: "m",
        mediaKind: "PREVIEW",
        uploadStatus: "READY",
        deletedAt: new Date().toISOString(),
      }),
      asset({
        id: "m",
        mediaKind: "PREVIEW",
        uploadStatus: "READY",
        artistProfileId: "profile-b",
      }),
    ];
    for (const a of cases) {
      const d = evaluatePreviewPlaybackAccess({
        authorizedArtistProfileId: "profile-a",
        asset: a,
      });
      expect(d.ok).toBe(false);
      if (!d.ok) expect(d.code).toBe("MEDIA_NOT_FOUND");
    }
  });
});
