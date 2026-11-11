/**
 * G2 media upload orchestration: intent + complete with integrity verification.
 */

import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "@/lib/db";
import { MediaDomainError } from "./errors";
import {
  isAllowedContentType,
  maxBytesForKind,
  maxIntentsPerProfilePerHour,
  profileStorageQuotaBytes,
} from "./limits";
import { allocateMediaObjectKey } from "./objectKey";
import type { MediaStoragePort, UploadGrant } from "./port";
import {
  findMediaAssetById,
  sumActiveBytesForProfile,
  countRecentIntentsForProfile,
  toMediaAssetRef,
} from "./repository";
import { assertMediaStatusTransition } from "./statusTransitions";
import type { MediaAssetRef, MediaKind, MediaUploadStatus } from "./types";
import { MEDIA_KINDS } from "./types";

function createAssetId(): string {
  return `ma_${randomBytes(16).toString("hex")}`;
}

function isMediaKind(value: string): value is MediaKind {
  return (MEDIA_KINDS as readonly string[]).includes(value);
}

function normalizeSha256(hex: string): string {
  return hex.trim().toLowerCase().replace(/^0x/, "");
}

function isSha256Hex(hex: string): boolean {
  return /^[a-f0-9]{64}$/.test(hex);
}

export type CreateUploadIntentInput = {
  artistProfileId: string;
  actorRef: string;
  mediaKind: string;
  contentType: string;
  sizeBytes: number;
  sha256Hex: string;
  idempotencyKey?: string | null;
};

export type CreateUploadIntentResult = {
  asset: MediaAssetRef;
  grant: UploadGrant;
};

export async function createMediaUploadIntent(
  input: CreateUploadIntentInput,
  storage: MediaStoragePort,
  client: PrismaClient = getPrisma(),
): Promise<CreateUploadIntentResult> {
  if (!isMediaKind(input.mediaKind)) {
    throw new MediaDomainError("MEDIA_INTENT_INVALID", "Invalid mediaKind", 400);
  }
  const contentType = input.contentType.trim().toLowerCase().split(";")[0]?.trim() ?? "";
  if (!isAllowedContentType(input.mediaKind, contentType)) {
    throw new MediaDomainError("MEDIA_CONTENT_TYPE_REJECTED", "Content type not allowed", 400);
  }
  const sizeBytes = Number(input.sizeBytes);
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    throw new MediaDomainError("MEDIA_SIZE_REJECTED", "Invalid size", 400);
  }
  if (sizeBytes > maxBytesForKind(input.mediaKind)) {
    throw new MediaDomainError("MEDIA_SIZE_REJECTED", "File exceeds pilot size limit", 413);
  }
  const declaredSha256 = normalizeSha256(input.sha256Hex);
  if (!isSha256Hex(declaredSha256)) {
    throw new MediaDomainError("MEDIA_INTENT_INVALID", "sha256Hex must be 64 hex chars", 400);
  }

  const idempotencyKey = input.idempotencyKey?.trim() || null;
  if (idempotencyKey) {
    const existing = await client.mediaAsset.findFirst({
      where: {
        artistProfileId: input.artistProfileId,
        createdByActorRef: input.actorRef,
        idempotencyKey,
        deletedAt: null,
      },
    });
    if (existing) {
      if (
        existing.mediaKind !== input.mediaKind ||
        existing.contentType !== contentType ||
        Number(existing.sizeBytes) !== sizeBytes ||
        existing.declaredSha256 !== declaredSha256
      ) {
        throw new MediaDomainError(
          "MEDIA_INTENT_INVALID",
          "Idempotency key reused with different payload",
          409,
        );
      }
      if (existing.uploadStatus === "READY") {
        throw new MediaDomainError(
          "MEDIA_INTENT_INVALID",
          "Asset already READY — create a new intent to replace",
          409,
        );
      }
      if (existing.uploadStatus === "PENDING" || existing.uploadStatus === "FAILED") {
        const grant = await storage.createUploadIntent({
          artistProfileId: input.artistProfileId,
          actorRef: input.actorRef,
          mediaKind: input.mediaKind,
          contentType,
          sizeBytes,
          sha256Hex: declaredSha256,
          objectKey: existing.storageKey,
        });
        return { asset: toMediaAssetRef(existing), grant };
      }
    }
  }

  const hourAgo = new Date(Date.now() - 60 * 60 * 1000);
  const recent = await countRecentIntentsForProfile(input.artistProfileId, hourAgo, client);
  if (recent >= maxIntentsPerProfilePerHour()) {
    throw new MediaDomainError("MEDIA_INTENT_INVALID", "Intent rate limit exceeded", 429);
  }

  const used = await sumActiveBytesForProfile(input.artistProfileId, client);
  if (used + sizeBytes > profileStorageQuotaBytes()) {
    throw new MediaDomainError("MEDIA_SIZE_REJECTED", "Profile storage quota exceeded", 413);
  }

  const assetId = createAssetId();
  const storageKey = allocateMediaObjectKey({
    artistProfileId: input.artistProfileId,
    mediaKind: input.mediaKind,
    assetId,
  });

  const row = await client.mediaAsset.create({
    data: {
      id: assetId,
      artistProfileId: input.artistProfileId,
      createdByActorRef: input.actorRef,
      storageProvider: "R2",
      storageKey,
      mediaKind: input.mediaKind,
      contentType,
      sizeBytes: BigInt(sizeBytes),
      declaredSha256,
      uploadStatus: "PENDING",
      version: 1,
      idempotencyKey,
    },
  });

  const grant = await storage.createUploadIntent({
    artistProfileId: input.artistProfileId,
    actorRef: input.actorRef,
    mediaKind: input.mediaKind,
    contentType,
    sizeBytes,
    sha256Hex: declaredSha256,
    objectKey: storageKey,
  });

  return { asset: toMediaAssetRef(row), grant };
}

export type CompleteUploadInput = {
  mediaAssetId: string;
  actorRef: string;
  artistProfileId: string;
};

export async function completeMediaUpload(
  input: CompleteUploadInput,
  storage: MediaStoragePort,
  client: PrismaClient = getPrisma(),
): Promise<MediaAssetRef> {
  const asset = await findMediaAssetById(input.mediaAssetId, client);
  if (!asset) {
    throw new MediaDomainError("MEDIA_NOT_FOUND", "MediaAsset not found", 404);
  }
  if (asset.artistProfileId !== input.artistProfileId) {
    throw new MediaDomainError("MEDIA_FORBIDDEN", "Asset does not belong to this profile", 403);
  }
  if (asset.createdByActorRef !== input.actorRef) {
    throw new MediaDomainError("MEDIA_FORBIDDEN", "Asset was not created by this Actor", 403);
  }

  if (asset.uploadStatus === "READY" && asset.verifiedSha256) {
    return asset;
  }

  let status: MediaUploadStatus = asset.uploadStatus;

  const transitionTo = async (next: MediaUploadStatus, extra?: { verifiedSha256?: string; sizeBytes?: number }) => {
    assertMediaStatusTransition(status, next);
    const row = await client.mediaAsset.update({
      where: { id: asset.id },
      data: {
        uploadStatus: next,
        verifiedSha256: extra?.verifiedSha256,
        sizeBytes: extra?.sizeBytes != null ? BigInt(extra.sizeBytes) : undefined,
      },
    });
    status = next;
    return toMediaAssetRef(row);
  };

  try {
    if (status === "PENDING") {
      await transitionTo("UPLOADED");
    }
    if (status === "UPLOADED") {
      await transitionTo("VERIFYING");
    }

    const meta = await storage.verifyUploadedObject(asset.storageKey, {
      contentType: asset.contentType,
      sizeBytes: asset.sizeBytes,
      sha256Hex: asset.declaredSha256,
    });

    if (!meta.sha256Hex) {
      throw new MediaDomainError("MEDIA_INTEGRITY_MISMATCH", "SHA-256 not obtained", 409);
    }

    return await transitionTo("READY", {
      verifiedSha256: meta.sha256Hex.toLowerCase(),
      sizeBytes: meta.sizeBytes,
    });
  } catch (e) {
    try {
      if (status !== "READY" && status !== "FAILED" && status !== "DELETED") {
        assertMediaStatusTransition(status, "FAILED");
        await client.mediaAsset.update({
          where: { id: asset.id },
          data: { uploadStatus: "FAILED" },
        });
      }
    } catch {
      // best-effort failure mark
    }
    if (e instanceof MediaDomainError) throw e;
    throw new MediaDomainError("MEDIA_PROVIDER_UNAVAILABLE", "Complete failed", 502);
  }
}
