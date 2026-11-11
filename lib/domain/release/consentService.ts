/**
 * G4-B5 durable participation consent (D-G4-03).
 *
 * Authority: authenticated Actor + server-computed payload hash.
 * Client-supplied hashes are never sufficient proof.
 * Admin cannot accept on behalf of third parties.
 */

import type { Prisma, PrismaClient } from "@prisma/client";
import { issueParticipationInvite } from "@/lib/domain/participation/invite";
import {
  CONSENT_PURPOSE,
  CONSENT_VERSION,
  INVITE_ACCEPT_STATEMENT_ID,
  OWNER_SELF_CONSENT_STATEMENT_ID,
  buildParticipationConsentPayload,
  participationConsentHash,
  type ConsentEvidenceStatus,
} from "@/lib/domain/sovereignty/consent";
import { reconcileParticipantConsent } from "./consentReconcile";

export type ConsentServiceErrorCode =
  | "NOT_FOUND"
  | "NOT_AUTHORIZED"
  | "NOT_DRAFT"
  | "ACTOR_REQUIRED"
  | "ADMIN_PROXY_FORBIDDEN"
  | "STATEMENT_MISMATCH"
  | "CLIENT_HASH_REJECTED"
  | "PARTICIPANT_UNBOUND";

export class ConsentServiceError extends Error {
  readonly code: ConsentServiceErrorCode;
  constructor(code: ConsentServiceErrorCode, message?: string) {
    super(message ?? code);
    this.code = code;
  }
}

type ParticipationWithRelease = Prisma.ParticipationGetPayload<{
  include: {
    release: {
      select: {
        id: true;
        actorRef: true;
        artistProfileId: true;
        version: true;
        status: true;
        soloCreator: true;
        title: true;
      };
    };
    invite: true;
    consentRecords: true;
  };
}>;

function assertActorRef(actorRef: string) {
  if (!actorRef.startsWith("moc:actor:")) throw new ConsentServiceError("ACTOR_REQUIRED");
}

export function currentConsentHashForParticipation(input: {
  participationId: string;
  actorRef: string;
  role: string;
  revenueSharePercent: number;
  revenueShareBps?: number | null;
  releaseId: string;
  releaseVersion: number;
}): string {
  return participationConsentHash(
    buildParticipationConsentPayload({
      participationId: input.participationId,
      actorRef: input.actorRef,
      role: input.role,
      revenueSharePercent: input.revenueSharePercent,
      revenueShareBps: input.revenueShareBps,
      releaseId: input.releaseId,
      releaseVersion: input.releaseVersion,
    })
  );
}

async function loadParticipation(
  prisma: PrismaClient | Prisma.TransactionClient,
  participationId: string
): Promise<ParticipationWithRelease> {
  const row = await prisma.participation.findUnique({
    where: { id: participationId },
    include: {
      release: {
        select: {
          id: true,
          actorRef: true,
          artistProfileId: true,
          version: true,
          status: true,
          soloCreator: true,
          title: true,
        },
      },
      invite: true,
      consentRecords: { orderBy: { acceptedAt: "desc" } },
    },
  });
  if (!row) throw new ConsentServiceError("NOT_FOUND");
  return row;
}

/**
 * Owner requests consent for a participation.
 * Unbound collaborator → issues invite. Owner self → returns statement id (no invented accept).
 */
export async function requestParticipationConsent(
  input: {
    participationId: string;
    actorRef: string;
    artistProfileId: string;
  },
  prisma: PrismaClient
) {
  assertActorRef(input.actorRef);
  const participation = await loadParticipation(prisma, input.participationId);
  if (participation.release.actorRef !== input.actorRef) {
    throw new ConsentServiceError("NOT_AUTHORIZED");
  }
  if (participation.release.artistProfileId !== input.artistProfileId) {
    throw new ConsentServiceError("NOT_AUTHORIZED");
  }
  if (participation.release.status !== "DRAFT") {
    throw new ConsentServiceError("NOT_DRAFT");
  }

  const isOwnerRow = participation.actorRef === participation.release.actorRef;

  if (isOwnerRow) {
    return {
      kind: "owner_self" as const,
      participationId: participation.id,
      releaseId: participation.release.id,
      statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      consentVersion: CONSENT_VERSION,
      consentPurpose: CONSENT_PURPOSE,
      inviteToken: null as string | null,
    };
  }

  if (participation.actorRef) {
    return {
      kind: "bound_collaborator" as const,
      participationId: participation.id,
      releaseId: participation.release.id,
      statementId: INVITE_ACCEPT_STATEMENT_ID,
      consentVersion: CONSENT_VERSION,
      consentPurpose: CONSENT_PURPOSE,
      inviteToken: null as string | null,
    };
  }

  const { token } = await issueParticipationInvite(
    { participationId: participation.id, ownerActorRef: input.actorRef },
    prisma
  );
  return {
    kind: "invite_issued" as const,
    participationId: participation.id,
    releaseId: participation.release.id,
    statementId: INVITE_ACCEPT_STATEMENT_ID,
    consentVersion: CONSENT_VERSION,
    consentPurpose: CONSENT_PURPOSE,
    inviteToken: token,
  };
}

/**
 * Actor accepts their own participation. Never accepts for another Actor.
 */
export async function acceptParticipationConsent(
  input: {
    participationId: string;
    actorRef: string;
    statementId: string;
    clientPayloadHash?: string;
    adminProxy?: boolean;
  },
  prisma: PrismaClient
) {
  assertActorRef(input.actorRef);
  if (input.adminProxy) throw new ConsentServiceError("ADMIN_PROXY_FORBIDDEN");

  return prisma.$transaction(async (tx) => {
    const participation = await loadParticipation(tx, input.participationId);
    if (participation.release.status !== "DRAFT") {
      throw new ConsentServiceError("NOT_DRAFT");
    }

    // Cannot accept a row already bound to a different actor.
    if (participation.actorRef && participation.actorRef !== input.actorRef) {
      throw new ConsentServiceError("ADMIN_PROXY_FORBIDDEN");
    }

    // Unbound non-owner must use invite token flow first.
    if (!participation.actorRef && participation.release.actorRef !== input.actorRef) {
      throw new ConsentServiceError("PARTICIPANT_UNBOUND");
    }

    // Solo owner row may be unbound — bind on self-consent.
    if (!participation.actorRef && participation.release.actorRef === input.actorRef) {
      await tx.participation.update({
        where: { id: participation.id },
        data: { actorRef: input.actorRef },
      });
    }

    const isOwnerSelf = participation.release.actorRef === input.actorRef;
    const expectedStatement = isOwnerSelf
      ? OWNER_SELF_CONSENT_STATEMENT_ID
      : INVITE_ACCEPT_STATEMENT_ID;
    if (input.statementId !== expectedStatement) {
      throw new ConsentServiceError("STATEMENT_MISMATCH");
    }

    const actorRef = input.actorRef;
    const payloadHash = currentConsentHashForParticipation({
      participationId: participation.id,
      actorRef,
      role: participation.role,
      revenueSharePercent: participation.revenueSharePercent,
      revenueShareBps: participation.revenueShareBps,
      releaseId: participation.release.id,
      releaseVersion: participation.release.version,
    });

    if (input.clientPayloadHash != null && input.clientPayloadHash !== payloadHash) {
      throw new ConsentServiceError("CLIENT_HASH_REJECTED");
    }

    const source = isOwnerSelf ? "OWNER_SELF" : "INVITE_ACCEPT";
    const existing = await tx.participationConsentRecord.findUnique({
      where: {
        participationId_actorRef_payloadHash: {
          participationId: participation.id,
          actorRef,
          payloadHash,
        },
      },
    });

    if (existing && existing.revokedAt == null) {
      return {
        consent: existing,
        idempotent: true as const,
        payloadHash,
        status: "VERIFIED" as const,
      };
    }

    if (existing?.revokedAt) {
      const revived = await tx.participationConsentRecord.update({
        where: { id: existing.id },
        data: {
          revokedAt: null,
          acceptedAt: new Date(),
          statementId: expectedStatement,
          consentVersion: CONSENT_VERSION,
          consentPurpose: CONSENT_PURPOSE,
          releaseVersion: participation.release.version,
          source,
        },
      });
      return {
        consent: revived,
        idempotent: false as const,
        payloadHash,
        status: "VERIFIED" as const,
      };
    }

    const created = await tx.participationConsentRecord.create({
      data: {
        participationId: participation.id,
        releaseId: participation.release.id,
        releaseVersion: participation.release.version,
        actorRef,
        payloadHash,
        consentVersion: CONSENT_VERSION,
        consentPurpose: CONSENT_PURPOSE,
        statementId: expectedStatement,
        source,
        acceptedAt: new Date(),
      },
    });

    if (participation.invite && source === "INVITE_ACCEPT") {
      await tx.participationInvite.update({
        where: { id: participation.invite.id },
        data: {
          acceptedAt: participation.invite.acceptedAt ?? new Date(),
          consentPayloadHash: payloadHash,
          consentVersion: CONSENT_VERSION,
          consentPurpose: CONSENT_PURPOSE,
        },
      });
    }

    return {
      consent: created,
      idempotent: false as const,
      payloadHash,
      status: "VERIFIED" as const,
    };
  });
}

export async function revokeParticipationConsent(
  input: { participationId: string; actorRef: string },
  prisma: PrismaClient
) {
  assertActorRef(input.actorRef);
  const participation = await loadParticipation(prisma, input.participationId);

  // Only the consenting actor may revoke their own evidence.
  if (participation.actorRef !== input.actorRef) {
    throw new ConsentServiceError("ADMIN_PROXY_FORBIDDEN");
  }

  const targets = participation.consentRecords.filter(
    (r) => r.actorRef === input.actorRef && r.revokedAt == null
  );
  if (!targets.length) throw new ConsentServiceError("NOT_FOUND");

  await prisma.participationConsentRecord.updateMany({
    where: { id: { in: targets.map((t) => t.id) }, revokedAt: null },
    data: { revokedAt: new Date() },
  });

  return { revoked: targets.length };
}

export type ConsentBoardRow = {
  participationId: string;
  displayName: string;
  role: string;
  actorRef: string | null;
  revenueSharePercent: number;
  revenueShareBps: number | null;
  isReleaseOwner: boolean;
  consentStatus: ConsentEvidenceStatus;
  publishEligible: boolean;
  inviteIssued: boolean;
  inviteAccepted: boolean;
  source: string;
  notes: string[];
};

export async function getReleaseConsentBoard(
  input: { releaseId: string; actorRef: string; artistProfileId: string },
  prisma: PrismaClient
): Promise<{
  releaseId: string;
  title: string;
  version: number;
  status: string;
  soloCreator: boolean;
  publishBlocked: boolean;
  rows: ConsentBoardRow[];
}> {
  assertActorRef(input.actorRef);
  const release = await prisma.musicRelease.findUnique({
    where: { id: input.releaseId },
    include: {
      participations: {
        include: {
          invite: true,
          consentRecords: { orderBy: { acceptedAt: "desc" } },
        },
      },
    },
  });
  if (!release) throw new ConsentServiceError("NOT_FOUND");
  if (
    release.actorRef !== input.actorRef ||
    release.artistProfileId !== input.artistProfileId
  ) {
    throw new ConsentServiceError("NOT_AUTHORIZED");
  }

  const rows: ConsentBoardRow[] = release.participations.map((p) => {
    const isOwner = p.actorRef === release.actorRef;
    const currentHash = p.actorRef
      ? currentConsentHashForParticipation({
          participationId: p.id,
          actorRef: p.actorRef,
          role: p.role,
          revenueSharePercent: p.revenueSharePercent,
          revenueShareBps: p.revenueShareBps,
          releaseId: release.id,
          releaseVersion: release.version,
        })
      : null;

    const active =
      p.actorRef && currentHash
        ? p.consentRecords.find(
            (r) =>
              r.actorRef === p.actorRef &&
              r.payloadHash === currentHash &&
              r.revokedAt == null
          )
        : null;
    const revokedOrStale =
      p.actorRef && currentHash
        ? p.consentRecords.find((r) => r.actorRef === p.actorRef)
        : null;

    const ownerSelfConsent = active
      ? {
          payloadHash: active.payloadHash,
          consentedAt: active.acceptedAt,
          matchesCurrentHash: true,
        }
      : revokedOrStale && currentHash && revokedOrStale.payloadHash !== currentHash
        ? {
            payloadHash: revokedOrStale.payloadHash,
            consentedAt: revokedOrStale.acceptedAt,
            matchesCurrentHash: false,
          }
        : revokedOrStale?.revokedAt
          ? {
              payloadHash: revokedOrStale.payloadHash,
              consentedAt: revokedOrStale.acceptedAt,
              matchesCurrentHash: false,
            }
          : null;

    const reconciled = reconcileParticipantConsent({
      participationId: p.id,
      actorRef: p.actorRef,
      isReleaseOwner: isOwner,
      soloCreatorRelease: release.soloCreator,
      currentConsentHash: currentHash,
      invite: p.invite
        ? {
            issued: true,
            acceptedAt: p.invite.acceptedAt,
            consentPayloadHash: p.invite.consentPayloadHash,
            consentVersion: p.invite.consentVersion,
            consentPurpose: p.invite.consentPurpose,
          }
        : null,
      rightsConsent: null,
      ownerSelfConsent: isOwner ? ownerSelfConsent : active
        ? {
            payloadHash: active.payloadHash,
            consentedAt: active.acceptedAt,
            matchesCurrentHash: true,
          }
        : null,
      adminProxyConsentClaimed: false,
    });

    let status = reconciled.status;
    let source = reconciled.source;
    if (active) {
      status = "VERIFIED";
      source = active.source === "OWNER_SELF" ? "owner_self" : "invite";
    } else if (revokedOrStale?.revokedAt) {
      status = "STALE";
    } else if (
      revokedOrStale &&
      currentHash &&
      revokedOrStale.payloadHash !== currentHash
    ) {
      status = "STALE";
    }

    return {
      participationId: p.id,
      displayName: p.displayName,
      role: p.role,
      actorRef: p.actorRef,
      revenueSharePercent: p.revenueSharePercent,
      revenueShareBps: p.revenueShareBps,
      isReleaseOwner: isOwner,
      consentStatus: status,
      publishEligible: status === "VERIFIED",
      inviteIssued: Boolean(p.invite),
      inviteAccepted: Boolean(p.invite?.acceptedAt),
      source,
      notes: reconciled.notes,
    };
  });

  return {
    releaseId: release.id,
    title: release.title,
    version: release.version,
    status: release.status,
    soloCreator: release.soloCreator,
    publishBlocked: rows.some((r) => !r.publishEligible),
    rows,
  };
}

/** Snapshots for publishService revalidation inside a transaction. */
export async function buildConsentSnapshotsForPublish(
  release: {
    id: string;
    actorRef: string;
    version: number;
    soloCreator: boolean;
    participations: Array<{
      id: string;
      actorRef: string | null;
      role: string;
      revenueSharePercent: number;
      revenueShareBps: number | null;
      invite: {
        acceptedAt: Date | null;
        consentPayloadHash: string | null;
        consentVersion: string | null;
        consentPurpose: string | null;
      } | null;
    }>;
  },
  prisma: PrismaClient | Prisma.TransactionClient
) {
  const ids = release.participations.map((p) => p.id);
  const records = ids.length
    ? await prisma.participationConsentRecord.findMany({
        where: { participationId: { in: ids }, revokedAt: null },
      })
    : [];
  const byPart = new Map<string, typeof records>();
  for (const r of records) {
    const list = byPart.get(r.participationId) ?? [];
    list.push(r);
    byPart.set(r.participationId, list);
  }

  return release.participations.map((p) => {
    const isOwner = p.actorRef === release.actorRef;
    const currentHash = p.actorRef
      ? currentConsentHashForParticipation({
          participationId: p.id,
          actorRef: p.actorRef,
          role: p.role,
          revenueSharePercent: p.revenueSharePercent,
          revenueShareBps: p.revenueShareBps,
          releaseId: release.id,
          releaseVersion: release.version,
        })
      : null;

    const partRecords = byPart.get(p.id) ?? [];
    const active =
      p.actorRef && currentHash
        ? partRecords.find((r) => r.actorRef === p.actorRef && r.payloadHash === currentHash)
        : undefined;
    const staleOther =
      p.actorRef && currentHash
        ? partRecords.find((r) => r.actorRef === p.actorRef && r.payloadHash !== currentHash)
        : undefined;

    const durableSelf = active
      ? {
          payloadHash: active.payloadHash,
          consentedAt: active.acceptedAt,
          matchesCurrentHash: true as const,
        }
      : staleOther
        ? {
            payloadHash: staleOther.payloadHash,
            consentedAt: staleOther.acceptedAt,
            matchesCurrentHash: false as const,
          }
        : null;

    const reconciled = reconcileParticipantConsent({
      participationId: p.id,
      actorRef: p.actorRef,
      isReleaseOwner: isOwner,
      soloCreatorRelease: release.soloCreator,
      currentConsentHash: currentHash,
      invite: p.invite
        ? {
            issued: true,
            acceptedAt: p.invite.acceptedAt,
            consentPayloadHash: p.invite.consentPayloadHash,
            consentVersion: p.invite.consentVersion,
            consentPurpose: p.invite.consentPurpose,
          }
        : null,
      rightsConsent: null,
      ownerSelfConsent: durableSelf,
      adminProxyConsentClaimed: false,
    });

    return {
      id: p.id,
      actorRef: p.actorRef,
      revenueSharePercent: p.revenueSharePercent,
      revenueShareBps: p.revenueShareBps,
      consentStatus: reconciled.status,
      isReleaseOwner: isOwner,
      adminProxyConsentClaimed: false,
    };
  });
}
