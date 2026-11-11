/**
 * G4-B2/B3 draftService — DRAFT persistence for Artist Studio.
 *
 * Wired to DRAFT-first `/api/releases` in B3. Legacy `persistMusicRelease`
 * remains for economics/pilot fixtures only — not for public Studio POST.
 */

import { Prisma, type PrismaClient } from "@prisma/client";

export type DraftTrackInput = {
  title: string;
  version?: string;
  durationSec?: number | null;
  explicit?: boolean;
  lyrics?: string;
  position?: number;
  masterMediaAssetId?: string | null;
  previewMediaAssetId?: string | null;
};

export type CreateDraftInput = {
  actorRef: string;
  artistProfileId: string;
  draftIdempotencyKey: string;
  title: string;
  releaseType: string;
  language: string;
  primaryGenre: string;
  secondaryGenre?: string;
  description?: string;
  soloCreator?: boolean;
  coverMediaAssetId?: string | null;
  tracks: DraftTrackInput[];
  participations: {
    displayName: string;
    email?: string | null;
    actorRef?: string | null;
    role: string;
    revenueSharePercent: number;
    revenueShareBps?: number | null;
  }[];
};

export type UpdateDraftInput = {
  releaseId: string;
  actorRef: string;
  artistProfileId: string;
  title?: string;
  description?: string;
  coverMediaAssetId?: string | null;
  tracks?: DraftTrackInput[];
};

export type CreateSuccessorInput = {
  originReleaseId: string;
  /** Verified session actor. Never taken from the request body. */
  actorRef: string;
  /** Profile already authorized with requireProfileAdmin. */
  artistProfileId: string;
  draftIdempotencyKey: string;
};

export type DraftServiceErrorCode =
  | "NOT_AUTHORIZED"
  | "NOT_DRAFT"
  | "MEDIA_CROSS_PROFILE"
  | "MEDIA_NOT_FOUND"
  | "IDEMPOTENCY_CONFLICT"
  | "IDEMPOTENCY_KEY_REQUIRED"
  | "ORIGIN_NOT_PUBLISHED"
  | "AMBIGUOUS_OWNERSHIP"
  | "SUCCESSOR_EXISTS";

export class DraftServiceError extends Error {
  readonly code: DraftServiceErrorCode;
  constructor(code: DraftServiceErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

async function assertMediaOwnedByProfile(
  prisma: PrismaClient,
  mediaAssetId: string | null | undefined,
  artistProfileId: string
): Promise<void> {
  if (!mediaAssetId) return;
  const asset = await prisma.mediaAsset.findFirst({
    where: { id: mediaAssetId, deletedAt: null },
    select: { id: true, artistProfileId: true },
  });
  if (!asset) throw new DraftServiceError("MEDIA_NOT_FOUND");
  if (asset.artistProfileId !== artistProfileId) {
    throw new DraftServiceError("MEDIA_CROSS_PROFILE");
  }
}

/**
 * Create DRAFT with actor/profile-scoped idempotency.
 * Replay with the same key returns the existing row (no duplicate).
 */
export async function createDraftRelease(
  input: CreateDraftInput,
  prisma: PrismaClient
) {
  const existing = await prisma.musicRelease.findFirst({
    where: {
      actorRef: input.actorRef,
      draftIdempotencyKey: input.draftIdempotencyKey,
    },
    include: { tracks: true, participations: true, work: true },
  });
  if (existing) {
    if (existing.artistProfileId && existing.artistProfileId !== input.artistProfileId) {
      throw new DraftServiceError("IDEMPOTENCY_CONFLICT");
    }
    return { release: existing, idempotent: true as const };
  }

  await assertMediaOwnedByProfile(prisma, input.coverMediaAssetId, input.artistProfileId);
  for (const track of input.tracks) {
    await assertMediaOwnedByProfile(prisma, track.masterMediaAssetId, input.artistProfileId);
    await assertMediaOwnedByProfile(prisma, track.previewMediaAssetId, input.artistProfileId);
  }

  const release = await prisma.$transaction(async (tx) => {
    const work = await tx.musicalWork.create({
      data: { actorRef: input.actorRef, title: input.title },
    });
    return tx.musicRelease.create({
      data: {
        workId: work.id,
        actorRef: input.actorRef,
        artistProfileId: input.artistProfileId,
        title: input.title,
        releaseType: input.releaseType,
        language: input.language,
        primaryGenre: input.primaryGenre,
        secondaryGenre: input.secondaryGenre ?? "",
        description: input.description ?? "",
        coverMediaAssetId: input.coverMediaAssetId ?? null,
        status: "DRAFT",
        soloCreator: input.soloCreator ?? true,
        draftIdempotencyKey: input.draftIdempotencyKey,
        tracks: {
          create: input.tracks.map((track, index) => ({
            title: track.title,
            version: track.version ?? "",
            durationSec: track.durationSec ?? null,
            explicit: track.explicit ?? false,
            lyrics: track.lyrics ?? "",
            position: track.position ?? index,
            masterMediaAssetId: track.masterMediaAssetId ?? null,
            previewMediaAssetId: track.previewMediaAssetId ?? null,
          })),
        },
        participations: {
          create: input.participations.map((p) => ({
            displayName: p.displayName,
            email: p.email ?? null,
            actorRef: p.actorRef ?? null,
            role: p.role,
            revenueSharePercent: p.revenueSharePercent,
            revenueShareBps: p.revenueShareBps ?? null,
          })),
        },
      },
      include: { tracks: true, participations: true, work: true },
    });
  });

  return { release, idempotent: false as const };
}

/**
 * New DRAFT that supersedes one PUBLISHED release (D-G4-05).
 *
 * Schema facts used, not extended:
 * - `MusicRelease.version` is an Int defaulting to 1. There is no sequence.
 * - The only existing fixture sets the child to `origin.version + 1`.
 * - `supersedesReleaseId` is an optional FK. Prisma exposes many children
 *   because every FK reverse relation is a list.
 * - B8A adds a unique index. PostgreSQL still allows many NULLs.
 *
 * Rule: one direct child. A later edit supersedes that child after it is
 * published. The origin row is locked with FOR UPDATE. The unique index
 * rejects a second insert if the lock check is raced. That database error
 * becomes SUCCESSOR_EXISTS. Same idempotency key returns the child.
 *
 * The child reuses the same MusicalWork. Catalog fields and participations
 * are copied. Consent rows are not. MediaAsset ids are copied only when the
 * asset is READY, not deleted, and owned by the authorized profile.
 * The origin row is not updated. No mint, checkout, deposit, or Fan grant.
 */
const successorInclude = {
  tracks: { orderBy: { position: "asc" as const } },
  participations: true,
  work: true,
};

function uniqueViolationKind(error: unknown): "successor" | "idempotency" | null {
  if (!error || typeof error !== "object") return null;
  const known = error as { code?: string; meta?: { target?: unknown }; message?: string };
  if (known.code !== "P2002") return null;
  const target = known.meta?.target;
  const fields = Array.isArray(target)
    ? target.map(String)
    : typeof target === "string"
      ? [target]
      : [];
  const blob = `${fields.join(" ")} ${known.message ?? ""}`;
  if (blob.includes("supersedesReleaseId")) return "successor";
  if (blob.includes("draftIdempotencyKey")) return "idempotency";
  return null;
}

export async function createSuccessorDraft(input: CreateSuccessorInput, prisma: PrismaClient) {
  const draftIdempotencyKey = input.draftIdempotencyKey.trim();
  if (!draftIdempotencyKey) throw new DraftServiceError("IDEMPOTENCY_KEY_REQUIRED");

  try {
    return await insertSuccessorDraft(input, draftIdempotencyKey, prisma);
  } catch (error) {
    const kind = uniqueViolationKind(error);
    if (kind === "successor") {
      throw new DraftServiceError("SUCCESSOR_EXISTS");
    }
    if (kind === "idempotency") {
      const existing = await prisma.musicRelease.findFirst({
        where: { actorRef: input.actorRef, draftIdempotencyKey },
        include: successorInclude,
      });
      if (
        existing &&
        existing.supersedesReleaseId === input.originReleaseId &&
        existing.artistProfileId === input.artistProfileId
      ) {
        return { release: existing, idempotent: true as const };
      }
      throw new DraftServiceError("IDEMPOTENCY_CONFLICT");
    }
    throw error;
  }
}

async function insertSuccessorDraft(
  input: CreateSuccessorInput,
  draftIdempotencyKey: string,
  prisma: PrismaClient
) {
  return prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id" FROM "MusicRelease" WHERE "id" = ${input.originReleaseId} FOR UPDATE
    `;
    if (!locked.length) throw new DraftServiceError("NOT_AUTHORIZED");

    const origin = await tx.musicRelease.findUnique({
      where: { id: input.originReleaseId },
      include: {
        tracks: { orderBy: { position: "asc" } },
        participations: true,
      },
    });
    if (!origin || origin.actorRef !== input.actorRef) {
      throw new DraftServiceError("NOT_AUTHORIZED");
    }

    if (origin.artistProfileId) {
      if (origin.artistProfileId !== input.artistProfileId) {
        throw new DraftServiceError("NOT_AUTHORIZED");
      }
    } else {
      const profiles = await tx.artistProfile.findMany({
        where: { actorRef: input.actorRef },
        select: { id: true },
      });
      if (profiles.length !== 1 || profiles[0]?.id !== input.artistProfileId) {
        throw new DraftServiceError("AMBIGUOUS_OWNERSHIP");
      }
    }

    if (origin.status !== "PUBLISHED") {
      throw new DraftServiceError("ORIGIN_NOT_PUBLISHED");
    }

    const byKey = await tx.musicRelease.findFirst({
      where: { actorRef: input.actorRef, draftIdempotencyKey },
      include: { tracks: true, participations: true, work: true },
    });
    if (byKey) {
      if (
        byKey.supersedesReleaseId === origin.id &&
        byKey.artistProfileId === input.artistProfileId
      ) {
        return { release: byKey, idempotent: true as const };
      }
      throw new DraftServiceError("IDEMPOTENCY_CONFLICT");
    }

    const coverMediaAssetId = await reusableMediaId(tx, origin.coverMediaAssetId, input.artistProfileId);
    const tracks = [];
    for (const track of origin.tracks) {
      tracks.push({
        title: track.title,
        version: track.version,
        durationSec: track.durationSec,
        explicit: track.explicit,
        lyrics: track.lyrics,
        position: track.position,
        masterMediaAssetId: await reusableMediaId(tx, track.masterMediaAssetId, input.artistProfileId),
        previewMediaAssetId: await reusableMediaId(tx, track.previewMediaAssetId, input.artistProfileId),
      });
    }

    const release = await tx.musicRelease.create({
      data: {
        workId: origin.workId,
        actorRef: input.actorRef,
        artistProfileId: input.artistProfileId,
        title: origin.title,
        releaseType: origin.releaseType,
        language: origin.language,
        primaryGenre: origin.primaryGenre,
        secondaryGenre: origin.secondaryGenre,
        description: origin.description,
        coverUrl: origin.coverUrl,
        coverMediaAssetId,
        status: "DRAFT",
        soloCreator: origin.soloCreator,
        pricingModels: origin.pricingModels,
        priceUsdc: origin.priceUsdc,
        network: origin.network,
        currency: origin.currency,
        tokenId: null,
        publishedAt: null,
        version: origin.version + 1,
        supersedesReleaseId: origin.id,
        draftIdempotencyKey,
        tracks: { create: tracks },
        participations: {
          create: origin.participations.map((p) => ({
            displayName: p.displayName,
            email: p.email,
            actorRef: p.actorRef,
            role: p.role,
            revenueSharePercent: p.revenueSharePercent,
            revenueShareBps: p.revenueShareBps,
          })),
        },
      },
      include: successorInclude,
    });

    return { release, idempotent: false as const };
  });
}

async function reusableMediaId(
  prisma: Prisma.TransactionClient,
  mediaAssetId: string | null,
  artistProfileId: string
): Promise<string | null> {
  if (!mediaAssetId) return null;
  const asset = await prisma.mediaAsset.findFirst({
    where: {
      id: mediaAssetId,
      artistProfileId,
      deletedAt: null,
      uploadStatus: "READY",
    },
    select: { id: true },
  });
  return asset?.id ?? null;
}

export async function getDraftRelease(
  input: { releaseId: string; actorRef: string; artistProfileId: string },
  prisma: PrismaClient
) {
  const release = await prisma.musicRelease.findFirst({
    where: {
      id: input.releaseId,
      actorRef: input.actorRef,
      artistProfileId: input.artistProfileId,
    },
    include: { tracks: { orderBy: { position: "asc" } }, participations: true, work: true },
  });
  if (!release) throw new DraftServiceError("NOT_AUTHORIZED");
  return release;
}

const releaseInclude = {
  tracks: { orderBy: { position: "asc" as const } },
  participations: true,
  work: true,
};

/**
 * List releases for an authorized profile, including unambiguous legacy rows
 * (artistProfileId null + actor owns exactly this one profile).
 */
export async function listReleasesForProfile(
  input: { actorRef: string; artistProfileId: string },
  prisma: PrismaClient
) {
  const profileCount = await prisma.artistProfile.count({
    where: { actorRef: input.actorRef },
  });
  const orFilter =
    profileCount === 1
      ? [
          { artistProfileId: input.artistProfileId },
          { artistProfileId: null, actorRef: input.actorRef },
        ]
      : [{ artistProfileId: input.artistProfileId }];

  return prisma.musicRelease.findMany({
    where: { OR: orFilter },
    orderBy: { createdAt: "desc" },
    include: releaseInclude,
  });
}

export async function getReleaseForProfile(
  input: { releaseId: string; actorRef: string; artistProfileId: string },
  prisma: PrismaClient
) {
  const release = await prisma.musicRelease.findUnique({
    where: { id: input.releaseId },
    include: releaseInclude,
  });
  if (!release) return null;

  const profileCount = await prisma.artistProfile.count({
    where: { actorRef: input.actorRef },
  });
  if (release.artistProfileId === input.artistProfileId) return release;
  if (
    release.artistProfileId == null &&
    release.actorRef === input.actorRef &&
    profileCount === 1
  ) {
    return release;
  }
  return null;
}

/**
 * Update only while status === DRAFT. Rejects PUBLISHED (D-G4-05 preparatory).
 */
export async function updateDraftRelease(input: UpdateDraftInput, prisma: PrismaClient) {
  const current = await prisma.musicRelease.findFirst({
    where: {
      id: input.releaseId,
      actorRef: input.actorRef,
      artistProfileId: input.artistProfileId,
    },
  });
  if (!current) throw new DraftServiceError("NOT_AUTHORIZED");
  if (current.status !== "DRAFT") throw new DraftServiceError("NOT_DRAFT");

  await assertMediaOwnedByProfile(prisma, input.coverMediaAssetId, input.artistProfileId);
  if (input.tracks) {
    for (const track of input.tracks) {
      await assertMediaOwnedByProfile(prisma, track.masterMediaAssetId, input.artistProfileId);
      await assertMediaOwnedByProfile(prisma, track.previewMediaAssetId, input.artistProfileId);
    }
  }

  return prisma.$transaction(async (tx) => {
    if (input.tracks) {
      await tx.musicTrack.deleteMany({ where: { releaseId: input.releaseId } });
      await tx.musicTrack.createMany({
        data: input.tracks.map((track, index) => ({
          releaseId: input.releaseId,
          title: track.title,
          version: track.version ?? "",
          durationSec: track.durationSec ?? null,
          explicit: track.explicit ?? false,
          lyrics: track.lyrics ?? "",
          position: track.position ?? index,
          masterMediaAssetId: track.masterMediaAssetId ?? null,
          previewMediaAssetId: track.previewMediaAssetId ?? null,
        })),
      });
    }

    return tx.musicRelease.update({
      where: { id: input.releaseId },
      data: {
        ...(input.title !== undefined ? { title: input.title } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.coverMediaAssetId !== undefined
          ? { coverMediaAssetId: input.coverMediaAssetId }
          : {}),
      },
      include: { tracks: { orderBy: { position: "asc" } }, participations: true, work: true },
    });
  });
}
