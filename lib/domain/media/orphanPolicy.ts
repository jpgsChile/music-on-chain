/**
 * Orphan object reconciliation policy (D6-G2-DEV-VERIFY).
 *
 * Case: PUT succeeded in object storage but complete never ran → MediaAsset stuck
 * in PENDING/UPLOADED/VERIFYING/FAILED while bytes may exist at storageKey.
 *
 * Safety rules:
 * - DEV buckets only (caller must assert environment).
 * - Never delete READY assets.
 * - Never delete by prefix/wildcard — exact storageKey only.
 * - Require minimum age before candidate status.
 * - Prefer soft-delete (DELETED) in Postgres before storage delete.
 * - Dry-run by default.
 */

import type { PrismaClient } from "@prisma/client";
import { getPrisma } from "@/lib/db";
import type { MediaStoragePort } from "./port";
import type { MediaUploadStatus } from "./types";

export const ORPHAN_CANDIDATE_STATUSES: readonly MediaUploadStatus[] = [
  "PENDING",
  "UPLOADED",
  "VERIFYING",
  "FAILED",
];

export type OrphanPolicyConfig = {
  /** Minimum age before an incomplete upload may be considered for cleanup. */
  minAgeMs: number;
  /** Max candidates processed per run. */
  limit: number;
  /** Must be true to allow storage deletes. */
  allowStorageDelete: boolean;
  /** Explicit DEV affirmation — required for any destructive action. */
  confirmDevEnvironment: boolean;
};

export const DEFAULT_ORPHAN_POLICY: OrphanPolicyConfig = {
  minAgeMs: 24 * 60 * 60 * 1000,
  limit: 50,
  allowStorageDelete: false,
  confirmDevEnvironment: false,
};

export type OrphanCandidate = {
  mediaAssetId: string;
  artistProfileId: string;
  storageKey: string;
  uploadStatus: MediaUploadStatus;
  createdAt: string;
  ageMs: number;
};

export async function listOrphanCandidates(
  client: PrismaClient = getPrisma(),
  cfg: Partial<OrphanPolicyConfig> = {},
): Promise<OrphanCandidate[]> {
  const conf = { ...DEFAULT_ORPHAN_POLICY, ...cfg };
  const cutoff = new Date(Date.now() - conf.minAgeMs);
  const rows = await client.mediaAsset.findMany({
    where: {
      deletedAt: null,
      uploadStatus: { in: [...ORPHAN_CANDIDATE_STATUSES] },
      createdAt: { lt: cutoff },
    },
    take: conf.limit,
    orderBy: { createdAt: "asc" },
  });
  const now = Date.now();
  return rows.map((r) => ({
    mediaAssetId: r.id,
    artistProfileId: r.artistProfileId,
    storageKey: r.storageKey,
    uploadStatus: r.uploadStatus as MediaUploadStatus,
    createdAt: r.createdAt.toISOString(),
    ageMs: now - r.createdAt.getTime(),
  }));
}

export type OrphanCleanupResult = {
  dryRun: boolean;
  scanned: number;
  softDeleted: number;
  storageDeleted: number;
  skipped: number;
  errors: Array<{ mediaAssetId: string; error: string }>;
};

/**
 * Reconcile incomplete uploads. Dry-run unless dryRun=false AND confirmDevEnvironment
 * AND allowStorageDelete for object deletion.
 */
export async function reconcileOrphanUploads(input: {
  storage?: MediaStoragePort;
  client?: PrismaClient;
  cfg?: Partial<OrphanPolicyConfig>;
  dryRun?: boolean;
}): Promise<OrphanCleanupResult> {
  const dryRun = input.dryRun !== false;
  const conf = { ...DEFAULT_ORPHAN_POLICY, ...input.cfg };
  const client = input.client ?? getPrisma();
  const candidates = await listOrphanCandidates(client, conf);
  const result: OrphanCleanupResult = {
    dryRun,
    scanned: candidates.length,
    softDeleted: 0,
    storageDeleted: 0,
    skipped: 0,
    errors: [],
  };

  if (!dryRun && !conf.confirmDevEnvironment) {
    throw new Error("ORPHAN_CLEANUP_REQUIRES_DEV_CONFIRMATION");
  }

  for (const c of candidates) {
    try {
      if (dryRun) {
        result.skipped += 1;
        continue;
      }
      await client.mediaAsset.update({
        where: { id: c.mediaAssetId },
        data: { uploadStatus: "DELETED", deletedAt: new Date() },
      });
      result.softDeleted += 1;

      if (conf.allowStorageDelete && input.storage) {
        await input.storage.deleteObject(c.storageKey);
        result.storageDeleted += 1;
      }
    } catch (e) {
      result.errors.push({
        mediaAssetId: c.mediaAssetId,
        error: e instanceof Error ? e.message : "unknown",
      });
    }
  }

  return result;
}
