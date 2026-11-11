import type { MediaAsset, PrismaClient } from "@prisma/client";
import { getPrisma } from "@/lib/db";
import type { MediaAssetRef, MediaKind, MediaUploadStatus } from "./types";

export function toMediaAssetRef(row: MediaAsset): MediaAssetRef {
  return {
    id: row.id,
    artistProfileId: row.artistProfileId,
    createdByActorRef: row.createdByActorRef,
    storageProvider: row.storageProvider,
    storageKey: row.storageKey,
    mediaKind: row.mediaKind as MediaKind,
    contentType: row.contentType,
    sizeBytes: Number(row.sizeBytes),
    declaredSha256: row.declaredSha256,
    verifiedSha256: row.verifiedSha256,
    uploadStatus: row.uploadStatus as MediaUploadStatus,
    version: row.version,
    supersedesAssetId: row.supersedesAssetId,
    idempotencyKey: row.idempotencyKey,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    deletedAt: row.deletedAt?.toISOString() ?? null,
  };
}

export async function findMediaAssetById(
  id: string,
  client: PrismaClient = getPrisma(),
): Promise<MediaAssetRef | null> {
  const row = await client.mediaAsset.findUnique({ where: { id } });
  if (!row || row.deletedAt) return null;
  return toMediaAssetRef(row);
}

export async function sumActiveBytesForProfile(
  artistProfileId: string,
  client: PrismaClient = getPrisma(),
): Promise<number> {
  const rows = await client.mediaAsset.findMany({
    where: {
      artistProfileId,
      deletedAt: null,
      uploadStatus: { in: ["PENDING", "UPLOADED", "VERIFYING", "READY"] },
    },
    select: { sizeBytes: true },
  });
  return rows.reduce((acc, r) => acc + Number(r.sizeBytes), 0);
}

export async function countRecentIntentsForProfile(
  artistProfileId: string,
  since: Date,
  client: PrismaClient = getPrisma(),
): Promise<number> {
  return client.mediaAsset.count({
    where: {
      artistProfileId,
      createdAt: { gte: since },
    },
  });
}
