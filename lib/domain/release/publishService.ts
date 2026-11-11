/**
 * G4-B2/B5 publishService — transactional DRAFT → PUBLISHED contract.
 *
 * D-G4-01…07 ACCEPTED (CTO 2026-11-05, DEV). Domain publish may run when
 * decisions are ACCEPTED. HTTP endpoint remains separately gated (B6).
 *
 * Security invariants:
 * - Does not return MASTER URLs or storage keys.
 * - Does not unlock Fan / checkout / deposits.
 * - Server sets publishedAt.
 * - Consent evidence revalidated inside the transaction (durable records).
 * - Client consent hashes are never trusted as proof.
 */

import type { Prisma, PrismaClient } from "@prisma/client";
import { buildConsentSnapshotsForPublish } from "./consentService";
import {
  D_G4_DECISION_STATUS,
  areDG4DecisionsAccepted,
  evaluatePublishPolicy,
  type PublishDenial,
  type PublishPolicyInput,
  type PublishPolicyMediaRef,
} from "./publishPolicy";

export type PublishServiceErrorCode =
  | "DECISION_GATE_INACTIVE"
  | "NOT_AUTHORIZED"
  | "NOT_FOUND"
  | "POLICY_DENIED"
  | "CONCURRENT_MODIFICATION";

export class PublishServiceError extends Error {
  readonly code: PublishServiceErrorCode;
  readonly denials?: PublishDenial[];
  constructor(code: PublishServiceErrorCode, message?: string, denials?: PublishDenial[]) {
    super(message ?? code);
    this.code = code;
    this.denials = denials;
  }
}

export type PublishReleaseInput = {
  releaseId: string;
  actorRef: string;
  artistProfileId: string;
  publishIdempotencyKey?: string;
  /**
   * Legacy test flag. Ignored when D-G4 decisions are ACCEPTED.
   * When decisions are not ACCEPTED, must be true to exercise policy in tests.
   */
  activateProposedRules?: boolean;
};

type ReleaseRow = Prisma.MusicReleaseGetPayload<{
  include: {
    tracks: true;
    participations: { include: { invite: true } };
  };
}>;

function toMediaRef(
  asset: {
    id: string;
    mediaKind: string;
    uploadStatus: string;
    artistProfileId: string;
    deletedAt: Date | null;
  } | null
): PublishPolicyMediaRef | null {
  if (!asset) return null;
  return {
    id: asset.id,
    mediaKind: asset.mediaKind,
    uploadStatus: asset.uploadStatus,
    artistProfileId: asset.artistProfileId,
    deletedAt: asset.deletedAt,
  };
}

async function loadPolicyInput(
  prisma: PrismaClient | Prisma.TransactionClient,
  release: ReleaseRow,
  actorRef: string,
  artistProfileId: string
): Promise<PublishPolicyInput> {
  const assetIds = new Set<string>();
  for (const t of release.tracks) {
    if (t.masterMediaAssetId) assetIds.add(t.masterMediaAssetId);
    if (t.previewMediaAssetId) assetIds.add(t.previewMediaAssetId);
  }
  const assets = assetIds.size
    ? await prisma.mediaAsset.findMany({
        where: { id: { in: [...assetIds] } },
        select: {
          id: true,
          mediaKind: true,
          uploadStatus: true,
          artistProfileId: true,
          deletedAt: true,
        },
      })
    : [];
  const byId = new Map(assets.map((a) => [a.id, a]));

  const participations = await buildConsentSnapshotsForPublish(release, prisma);

  return {
    actorRef,
    authorizedArtistProfileId: artistProfileId,
    release: {
      id: release.id,
      status: release.status,
      actorRef: release.actorRef,
      artistProfileId: release.artistProfileId,
      version: release.version,
      soloCreator: release.soloCreator,
    },
    tracks: release.tracks.map((t) => ({
      id: t.id,
      masterMediaAssetId: t.masterMediaAssetId,
      previewMediaAssetId: t.previewMediaAssetId,
      master: toMediaRef(t.masterMediaAssetId ? byId.get(t.masterMediaAssetId) ?? null : null),
      preview: toMediaRef(t.previewMediaAssetId ? byId.get(t.previewMediaAssetId) ?? null : null),
    })),
    participations,
  };
}

/**
 * Publish DRAFT → PUBLISHED under ACCEPTED D-G4 policy.
 * Idempotent when already PUBLISHED by the same owner (optional key recorded).
 */
export async function publishRelease(input: PublishReleaseInput, prisma: PrismaClient) {
  const rulesActive = areDG4DecisionsAccepted() || input.activateProposedRules === true;
  if (!rulesActive) {
    throw new PublishServiceError(
      "DECISION_GATE_INACTIVE",
      `D-G4 decisions are ${D_G4_DECISION_STATUS}`
    );
  }

  return prisma.$transaction(async (tx) => {
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "MusicRelease" WHERE "id" = ${input.releaseId} FOR UPDATE
    `;
    if (!rows.length) throw new PublishServiceError("NOT_FOUND");

    const release = await tx.musicRelease.findUnique({
      where: { id: input.releaseId },
      include: {
        tracks: true,
        participations: { include: { invite: true } },
      },
    });
    if (!release) throw new PublishServiceError("NOT_FOUND");

    if (
      release.actorRef !== input.actorRef ||
      release.artistProfileId !== input.artistProfileId
    ) {
      throw new PublishServiceError("NOT_AUTHORIZED");
    }

    if (release.status === "PUBLISHED") {
      if (
        input.publishIdempotencyKey &&
        release.publishIdempotencyKey &&
        release.publishIdempotencyKey !== input.publishIdempotencyKey
      ) {
        throw new PublishServiceError("CONCURRENT_MODIFICATION");
      }
      return {
        release,
        idempotent: true as const,
        publishedAt: release.publishedAt,
      };
    }

    if (input.publishIdempotencyKey) {
      const clash = await tx.musicRelease.findFirst({
        where: {
          actorRef: input.actorRef,
          publishIdempotencyKey: input.publishIdempotencyKey,
          NOT: { id: input.releaseId },
        },
        select: { id: true },
      });
      if (clash) throw new PublishServiceError("CONCURRENT_MODIFICATION");
    }

    const policyInput = await loadPolicyInput(
      tx,
      release,
      input.actorRef,
      input.artistProfileId
    );
    const decision = evaluatePublishPolicy(policyInput, { activateProposedRules: true });
    if (!decision.ok) {
      throw new PublishServiceError("POLICY_DENIED", "publish policy denied", decision.denials);
    }

    const publishedAt = new Date();
    const updated = await tx.musicRelease.updateMany({
      where: { id: input.releaseId, status: "DRAFT" },
      data: {
        status: "PUBLISHED",
        publishedAt,
        ...(input.publishIdempotencyKey
          ? { publishIdempotencyKey: input.publishIdempotencyKey }
          : {}),
      },
    });
    if (updated.count !== 1) {
      throw new PublishServiceError("CONCURRENT_MODIFICATION");
    }

    const fresh = await tx.musicRelease.findUniqueOrThrow({
      where: { id: input.releaseId },
      include: {
        tracks: true,
        participations: { include: { invite: true } },
      },
    });

    return {
      release: fresh,
      idempotent: false as const,
      publishedAt,
    };
  });
}
