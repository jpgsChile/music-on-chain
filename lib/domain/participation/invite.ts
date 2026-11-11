import { randomBytes } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { hashSessionToken } from "@/lib/auth/actorSession";
import { getPrisma } from "@/lib/db";
import {
  CONSENT_PURPOSE,
  CONSENT_VERSION,
  INVITE_ACCEPT_STATEMENT_ID,
  buildParticipationConsentPayload,
  participationConsentHash,
} from "@/lib/domain/sovereignty/consent";

/** Test-only pause between the participation read and the invite read. */
let acceptReadBarrier: (() => Promise<void>) | null = null;

export function setAcceptReadBarrierForTests(barrier: (() => Promise<void>) | null): void {
  if (process.env.NODE_ENV !== "test") throw new Error("TEST_ONLY");
  acceptReadBarrier = barrier;
}

async function rejectConflictingConsent(
  tx: Pick<PrismaClient, "participation">,
  participationId: string,
  callerActorRef: string
): Promise<never> {
  const bound = await tx.participation.findUnique({
    where: { id: participationId },
    select: { actorRef: true },
  });
  if (bound?.actorRef && bound.actorRef !== callerActorRef) throw new Error("ALREADY_BOUND");
  throw new Error("CONSENT_VERSION_MISMATCH");
}

export type ParticipationBindingStatus = "pending" | "invited" | "bound";

export function participationBindingStatus(input: {
  actorRef: string | null;
  invited: boolean;
}): ParticipationBindingStatus {
  if (input.actorRef) return "bound";
  if (input.invited) return "invited";
  return "pending";
}

export async function issueParticipationInvite(
  input: { participationId: string; ownerActorRef: string },
  client: PrismaClient = getPrisma()
): Promise<{ token: string }> {
  const participation = await client.participation.findUnique({
    where: { id: input.participationId },
    include: { release: { select: { actorRef: true } }, invite: true },
  });
  if (!participation) throw new Error("PARTICIPATION_NOT_FOUND");
  if (participation.release.actorRef !== input.ownerActorRef) throw new Error("FORBIDDEN");
  if (participation.actorRef) throw new Error("ALREADY_BOUND");

  const token = randomBytes(32).toString("base64url");
  const tokenHash = hashSessionToken(token);
  await client.participationInvite.upsert({
    where: { participationId: participation.id },
    create: {
      participationId: participation.id,
      tokenHash,
      createdByActorRef: input.ownerActorRef,
    },
    update: {
      tokenHash,
      createdByActorRef: input.ownerActorRef,
      acceptedAt: null,
      consentPayloadHash: null,
      consentVersion: null,
      consentPurpose: null,
    },
  });
  return { token };
}

export async function acceptParticipationInvite(
  input: { token: string; actorRef: string; expectedConsentHash?: string },
  client: PrismaClient = getPrisma()
): Promise<{
  participationId: string;
  actorRef: string;
  consentPayloadHash: string;
  consentStatus: "VERIFIED";
  legalTitle: false;
  idempotent: boolean;
}> {
  const token = input.token.trim();
  if (!token) throw new Error("INVALID_INVITE");
  if (!input.actorRef.startsWith("moc:actor:")) throw new Error("INVALID_ACTOR");
  const tokenHash = hashSessionToken(token);
  const invite = await client.participationInvite.findUnique({
    where: { tokenHash },
    include: {
      participation: {
        include: { release: { select: { id: true, actorRef: true, version: true } } },
      },
    },
  });
  if (!invite) throw new Error("INVALID_INVITE");
  if (invite.participation.release.actorRef === input.actorRef) {
    throw new Error("OWNER_CANNOT_ACCEPT_COLLABORATOR_INVITE");
  }

  const decision = await client.$transaction(async (tx) => {
    const current = await tx.participation.findUnique({
      where: { id: invite.participationId },
      include: { release: { select: { id: true, actorRef: true, version: true } } },
    });
    if (!current) throw new Error("PARTICIPATION_NOT_FOUND");
    if (acceptReadBarrier) await acceptReadBarrier();
    const stored = await tx.participationInvite.findUnique({
      where: { participationId: current.id },
    });
    if (!stored) throw new Error("PARTICIPATION_NOT_FOUND");
    if (current.release.actorRef === input.actorRef) {
      throw new Error("OWNER_CANNOT_ACCEPT_COLLABORATOR_INVITE");
    }
    const payload = buildParticipationConsentPayload({
      participationId: current.id,
      actorRef: input.actorRef,
      role: current.role,
      revenueSharePercent: current.revenueSharePercent,
      revenueShareBps: current.revenueShareBps,
      releaseId: current.release.id,
      releaseVersion: current.release.version,
    });
    const consentPayloadHash = participationConsentHash(payload);
    if (current.actorRef && current.actorRef !== input.actorRef) throw new Error("ALREADY_BOUND");
    if (input.expectedConsentHash && input.expectedConsentHash !== consentPayloadHash) {
      await rejectConflictingConsent(tx, current.id, input.actorRef);
    }
    if (stored.acceptedAt && !stored.consentPayloadHash) {
      throw new Error("LEGACY_CONSENT_UNVERIFIED");
    }
    if (stored.consentPayloadHash && stored.consentPayloadHash !== consentPayloadHash) {
      await rejectConflictingConsent(tx, current.id, input.actorRef);
    }
    if (
      current.actorRef === input.actorRef &&
      stored.acceptedAt &&
      stored.consentPayloadHash === consentPayloadHash
    ) {
      return { consentPayloadHash, idempotent: true as const };
    }

    if (!current.actorRef) {
      const claimed = await tx.participation.updateMany({
        where: { id: current.id, actorRef: null },
        data: { actorRef: input.actorRef },
      });
      if (claimed.count !== 1) {
        const winner = await tx.participation.findUnique({ where: { id: current.id } });
        if (winner?.actorRef !== input.actorRef) throw new Error("ALREADY_BOUND");
      }
    }

    const stamped = await tx.participationInvite.updateMany({
      where: { id: stored.id, consentPayloadHash: null },
      data: {
        acceptedAt: stored.acceptedAt ?? new Date(),
        consentPayloadHash,
        consentVersion: CONSENT_VERSION,
        consentPurpose: CONSENT_PURPOSE,
      },
    });
    if (stamped.count !== 1) {
      const again = await tx.participationInvite.findUnique({ where: { id: stored.id } });
      if (again?.consentPayloadHash === consentPayloadHash) {
        await tx.participationConsentRecord.upsert({
          where: {
            participationId_actorRef_payloadHash: {
              participationId: current.id,
              actorRef: input.actorRef,
              payloadHash: consentPayloadHash,
            },
          },
          create: {
            participationId: current.id,
            releaseId: current.release.id,
            releaseVersion: current.release.version,
            actorRef: input.actorRef,
            payloadHash: consentPayloadHash,
            consentVersion: CONSENT_VERSION,
            consentPurpose: CONSENT_PURPOSE,
            statementId: INVITE_ACCEPT_STATEMENT_ID,
            source: "INVITE_ACCEPT",
            acceptedAt: again?.acceptedAt ?? new Date(),
          },
          update: { revokedAt: null },
        });
        return { consentPayloadHash, idempotent: true as const };
      }
      await rejectConflictingConsent(tx, current.id, input.actorRef);
    }

    await tx.participationConsentRecord.upsert({
      where: {
        participationId_actorRef_payloadHash: {
          participationId: current.id,
          actorRef: input.actorRef,
          payloadHash: consentPayloadHash,
        },
      },
      create: {
        participationId: current.id,
        releaseId: current.release.id,
        releaseVersion: current.release.version,
        actorRef: input.actorRef,
        payloadHash: consentPayloadHash,
        consentVersion: CONSENT_VERSION,
        consentPurpose: CONSENT_PURPOSE,
        statementId: INVITE_ACCEPT_STATEMENT_ID,
        source: "INVITE_ACCEPT",
        acceptedAt: new Date(),
      },
      update: { revokedAt: null, acceptedAt: new Date() },
    });

    return { consentPayloadHash, idempotent: false as const };
  });

  return {
    participationId: invite.participationId,
    actorRef: input.actorRef,
    consentPayloadHash: decision.consentPayloadHash,
    consentStatus: "VERIFIED",
    legalTitle: false,
    idempotent: decision.idempotent,
  };
}

export type ParticipationInvitePreview = {
  displayName: string;
  releaseTitle: string;
  currentIsOwner: boolean;
  alreadyBound: boolean;
  boundToCurrentUser: boolean;
  canAccept: boolean;
};

export async function previewParticipationInvite(
  input: { token: string; actorRef: string },
  client: PrismaClient = getPrisma()
): Promise<ParticipationInvitePreview> {
  const token = input.token.trim();
  if (!token) throw new Error("INVALID_INVITE");
  const invite = await client.participationInvite.findUnique({
    where: { tokenHash: hashSessionToken(token) },
    include: {
      participation: {
        include: { release: { select: { actorRef: true, title: true } } },
      },
    },
  });
  if (!invite) throw new Error("INVALID_INVITE");
  const currentIsOwner = invite.participation.release.actorRef === input.actorRef;
  const alreadyBound = Boolean(invite.participation.actorRef);
  return {
    displayName: invite.participation.displayName,
    releaseTitle: invite.participation.release.title,
    currentIsOwner,
    alreadyBound,
    boundToCurrentUser: invite.participation.actorRef === input.actorRef,
    canAccept: !invite.acceptedAt && !alreadyBound && !currentIsOwner,
  };
}
