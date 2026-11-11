/**
 * Domain media types for D1-B / D6-G2. No Cloudflare / S3 / AWS SDK imports.
 */

export const MEDIA_KINDS = ["MASTER", "PREVIEW", "COVER"] as const;
export type MediaKind = (typeof MEDIA_KINDS)[number];

/** Upload lifecycle. READY only after server-verified SHA-256 of stored bytes. */
export const MEDIA_UPLOAD_STATUSES = [
  "PENDING",
  "UPLOADED",
  "VERIFYING",
  "READY",
  "FAILED",
  "DELETED",
] as const;
export type MediaUploadStatus = (typeof MEDIA_UPLOAD_STATUSES)[number];

/** Logical storage provider id — adapters map this; domain stays provider-agnostic. */
export type MediaStorageProvider = "R2" | string;

/**
 * Durable media reference owned by an ArtistProfile.
 * Object bytes live behind MediaStoragePort; this is metadata only.
 */
export type MediaAssetRef = {
  id: string;
  artistProfileId: string;
  createdByActorRef: string;
  storageProvider: MediaStorageProvider;
  storageKey: string;
  mediaKind: MediaKind;
  contentType: string;
  sizeBytes: number;
  declaredSha256: string;
  verifiedSha256: string | null;
  uploadStatus: MediaUploadStatus;
  version: number;
  supersedesAssetId: string | null;
  idempotencyKey: string | null;
  createdAt: string;
  updatedAt: string;
  deletedAt: string | null;
};
