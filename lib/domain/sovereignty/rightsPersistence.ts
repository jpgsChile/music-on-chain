import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { canonicalJson, sha256Hex } from "./canonical";
import { rightsVersionHash, type DisputeState, type RightsKind } from "./rights";

/**
 * Persistent rights. DomainRight is not reused: it has no version, consent, or history,
 * and its store overwrites a row in place.
 * Nothing here writes an entitlement or a settlement.
 */

const DISPUTE_EDGES: Record<string, DisputeState[]> = {
  OPEN: ["UNDER_REVIEW", "CLOSED_UNRESOLVED"],
  UNDER_REVIEW: ["AWAITING_PARTIES", "RESOLVED", "CLOSED_UNRESOLVED"],
  AWAITING_PARTIES: ["RESOLVED", "CLOSED_UNRESOLVED"],
  RESOLVED: ["APPEALED"],
  CLOSED_UNRESOLVED: [],
  APPEALED: [],
};

export function createRightsRepository(client: PrismaClient) {
  return {
    async createClaim(input: {
      id: string;
      actorRef: string;
      objectKind: string;
      objectId: string;
      kind: RightsKind;
      statement: string;
    }) {
      const version = 1;
      const versionHash = rightsVersionHash({ ...input, version });
      return client.rightsClaim.create({
        data: {
          id: input.id,
          actorRef: input.actorRef,
          objectKind: input.objectKind,
          objectId: input.objectId,
          kind: input.kind,
          statement: input.statement,
          version,
          state: "DRAFT",
          versionHash,
          legalTitle: false,
        },
      });
    },

    async declare(claimId: string, sessionActorRef: string) {
      const updated = await client.rightsClaim.updateMany({
        where: { id: claimId, actorRef: sessionActorRef, state: "DRAFT" },
        data: { state: "DECLARED" },
      });
      if (updated.count !== 1) await explainClaim(client, claimId, sessionActorRef);
      return requiredClaim(client, claimId);
    },

    async requestConsent(claimId: string, sessionActorRef: string, parties: string[]) {
      if (parties.length === 0) throw new Error("CONSENT_PARTIES_REQUIRED");
      const unique = [...new Set(parties)];
      await client.$transaction(async (tx) => {
        const claim = await tx.rightsClaim.findUnique({ where: { id: claimId } });
        if (!claim) throw new Error("UNKNOWN_CLAIM");
        if (claim.actorRef !== sessionActorRef) throw new Error("FORBIDDEN");
        if (claim.state === "PENDING_CONSENT" || claim.state === "ACCEPTED" || claim.state === "DISPUTED") {
          throw new Error("PARTIES_FROZEN");
        }
        if (claim.state !== "DECLARED") throw new Error("INVALID_CLAIM_TRANSITION");
        await tx.rightsClaimParty.createMany({
          data: unique.map((actorRef) => ({ id: `${claimId}:${actorRef}`, claimId, actorRef })),
        });
        await tx.rightsClaim.update({ where: { id: claimId }, data: { state: "PENDING_CONSENT" } });
      });
      return requiredClaim(client, claimId);
    },

    async recordConsent(input: {
      claimId: string;
      sessionActorRef: string;
      payloadHash: string;
      onBehalfOf?: string;
    }) {
      if (input.onBehalfOf && input.onBehalfOf !== input.sessionActorRef) throw new Error("FORBIDDEN");
      return client.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "RightsClaim" WHERE "id" = ${input.claimId} FOR UPDATE`;
        const claim = await tx.rightsClaim.findUnique({
          where: { id: input.claimId },
          include: { parties: true, consents: true },
        });
        if (!claim) throw new Error("UNKNOWN_CLAIM");
        if (claim.state !== "PENDING_CONSENT" && claim.state !== "ACCEPTED") {
          throw new Error("INVALID_CLAIM_TRANSITION");
        }
        if (!claim.parties.some((party) => party.actorRef === input.sessionActorRef)) {
          throw new Error("FORBIDDEN");
        }
        if (input.payloadHash !== claim.versionHash) throw new Error("CONSENT_VERSION_MISMATCH");
        const existing = claim.consents.find((row) => row.actorRef === input.sessionActorRef);
        if (existing) {
          if (existing.payloadHash !== input.payloadHash) throw new Error("CONSENT_VERSION_MISMATCH");
          return tx.rightsClaim.findUnique({ where: { id: claim.id }, include: { consents: true, parties: true } });
        }
        try {
          await tx.rightsConsent.create({
            data: {
              id: `${claim.id}:${input.sessionActorRef}`,
              claimId: claim.id,
              actorRef: input.sessionActorRef,
              payloadHash: input.payloadHash,
              version: claim.version,
            },
          });
        } catch (error) {
          if (isUniqueConflict(error)) throw new Error("CONSENT_REUSED");
          throw error;
        }
        const consents = await tx.rightsConsent.findMany({ where: { claimId: claim.id } });
        const complete =
          claim.parties.length > 0 &&
          claim.parties.every((party) =>
            consents.some(
              (row) =>
                row.actorRef === party.actorRef &&
                row.payloadHash === claim.versionHash &&
                row.version === claim.version
            )
          );
        if (complete) {
          await tx.rightsClaim.updateMany({
            where: { id: claim.id, state: "PENDING_CONSENT", versionHash: claim.versionHash },
            data: { state: "ACCEPTED" },
          });
        }
        return tx.rightsClaim.findUnique({ where: { id: claim.id }, include: { consents: true, parties: true } });
      });
    },

    async supersede(claimId: string, sessionActorRef: string, statement: string) {
      return client.$transaction(async (tx) => {
        const previous = await tx.rightsClaim.findUnique({ where: { id: claimId } });
        if (!previous) throw new Error("UNKNOWN_CLAIM");
        if (previous.actorRef !== sessionActorRef) throw new Error("FORBIDDEN");
        if (previous.state !== "ACCEPTED" && previous.state !== "DECLARED") {
          throw new Error("INVALID_CLAIM_TRANSITION");
        }
        const moved = await tx.rightsClaim.updateMany({
          where: { id: claimId, state: previous.state },
          data: { state: "SUPERSEDED" },
        });
        if (moved.count !== 1) throw new Error("INVALID_CLAIM_TRANSITION");
        const nextId = `${previous.id}:v${previous.version + 1}`;
        const version = previous.version + 1;
        const versionHash = rightsVersionHash({
          id: nextId,
          actorRef: previous.actorRef,
          objectKind: previous.objectKind,
          objectId: previous.objectId,
          kind: previous.kind as RightsKind,
          statement,
          version,
        });
        return tx.rightsClaim.create({
          data: {
            id: nextId,
            actorRef: previous.actorRef,
            objectKind: previous.objectKind,
            objectId: previous.objectId,
            kind: previous.kind,
            statement,
            version,
            state: "DECLARED",
            versionHash,
            legalTitle: false,
            supersedesId: previous.id,
          },
        });
      });
    },

    async createAgreement(id: string, claimIds: string[]) {
      if (claimIds.length === 0) throw new Error("AGREEMENT_CLAIMS_REQUIRED");
      const claims = await client.rightsClaim.findMany({
        where: { id: { in: claimIds } },
        include: { parties: true },
      });
      if (claims.length !== claimIds.length) throw new Error("UNKNOWN_CLAIM");
      const ordered = claimIds.map((claimId) => claims.find((claim) => claim.id === claimId)!);
      const versionHash = agreementFingerprint(id, ordered);
      const state = "PENDING_CONSENT";
      return client.rightsAgreement.create({
        data: {
          id,
          versionHash,
          state,
          legalTitle: false,
          claims: { create: claimIds.map((claimId) => ({ claimId })) },
        },
      });
    },

    async closeAgreement(agreementId: string, sessionActorRef: string) {
      return client.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT "id" FROM "RightsAgreement" WHERE "id" = ${agreementId} FOR UPDATE`;
        const agreement = await tx.rightsAgreement.findUnique({
          where: { id: agreementId },
          include: { claims: { include: { claim: { include: { parties: true, consents: true } } } } },
        });
        if (!agreement) throw new Error("UNKNOWN_AGREEMENT");
        const claims = agreement.claims.map((link) => link.claim);
        const involved = claims.every(
          (claim) =>
            claim.actorRef === sessionActorRef || claim.parties.some((party) => party.actorRef === sessionActorRef)
        );
        if (!involved || claims.length === 0) throw new Error("FORBIDDEN");
        if (agreement.state === "ACCEPTED") return agreement;
        if (agreementFingerprint(agreement.id, claims) !== agreement.versionHash) throw new Error("STALE_VERSION");
        for (const claim of claims) {
          if (claim.state === "SUPERSEDED") throw new Error("STALE_VERSION");
          if (claim.state !== "ACCEPTED" || claim.parties.length === 0) throw new Error("AGREEMENT_NOT_ACCEPTED");
          const complete = claim.parties.every((party) =>
            claim.consents.some(
              (row) =>
                row.actorRef === party.actorRef &&
                row.payloadHash === claim.versionHash &&
                row.version === claim.version
            )
          );
          if (!complete) throw new Error("AGREEMENT_NOT_ACCEPTED");
        }
        const updated = await tx.rightsAgreement.updateMany({
          where: { id: agreement.id, state: "PENDING_CONSENT", versionHash: agreement.versionHash },
          data: { state: "ACCEPTED" },
        });
        if (updated.count !== 1) {
          const current = await tx.rightsAgreement.findUnique({ where: { id: agreement.id } });
          if (current?.state === "ACCEPTED") return current;
          throw new Error("INVALID_AGREEMENT_TRANSITION");
        }
        return tx.rightsAgreement.findUnique({ where: { id: agreement.id } });
      });
    },

    async addEvidence(input: { id: string; contentHash: string; locator: string; claimId?: string; disputeId?: string }) {
      return client.rightsEvidence.create({
        data: {
          id: input.id,
          contentHash: input.contentHash,
          locator: input.locator,
          claimId: input.claimId,
          disputeId: input.disputeId,
        },
      });
    },

    async openDispute(input: {
      id: string;
      claimId: string;
      sessionActorRef: string;
      reason: string;
      occurredAt?: Date;
    }) {
      return client.$transaction(async (tx) => {
        const claim = await tx.rightsClaim.findUnique({
          where: { id: input.claimId },
          include: { parties: true },
        });
        if (!claim) throw new Error("UNKNOWN_CLAIM");
        const allowed =
          claim.actorRef === input.sessionActorRef ||
          claim.parties.some((party) => party.actorRef === input.sessionActorRef);
        if (!allowed) throw new Error("FORBIDDEN");
        if (claim.state === "DRAFT" || claim.state === "SUPERSEDED") {
          throw new Error("INVALID_CLAIM_TRANSITION");
        }
        const dispute = await tx.rightsDispute.create({
          data: {
            id: input.id,
            claimId: claim.id,
            openedBy: input.sessionActorRef,
            objectKind: claim.objectKind,
            objectId: claim.objectId,
            version: claim.version,
            reason: input.reason,
            state: "OPEN",
            settlementEffect: "NONE",
          },
        });
        await tx.rightsClaim.update({ where: { id: claim.id }, data: { state: "DISPUTED" } });
        await tx.rightsDisputeEvent.create({
          data: {
            id: randomUUID(),
            disputeId: dispute.id,
            fromState: null,
            toState: "OPEN",
            actorRef: input.sessionActorRef,
            authority: input.sessionActorRef,
            reason: input.reason,
            occurredAt: input.occurredAt ?? new Date(),
          },
        });
        return dispute;
      });
    },

    async transitionDispute(input: {
      disputeId: string;
      sessionActorRef: string;
      to: DisputeState;
      reason: string;
      occurredAt?: Date;
    }) {
      return client.$transaction(async (tx) => {
        const dispute = await tx.rightsDispute.findUnique({
          where: { id: input.disputeId },
          include: { claim: { include: { parties: true } } },
        });
        if (!dispute) throw new Error("UNKNOWN_DISPUTE");
        const allowed =
          dispute.openedBy === input.sessionActorRef ||
          dispute.claim.actorRef === input.sessionActorRef ||
          dispute.claim.parties.some((party) => party.actorRef === input.sessionActorRef);
        if (!allowed) throw new Error("FORBIDDEN");
        const next = DISPUTE_EDGES[dispute.state] ?? [];
        if (!next.includes(input.to)) throw new Error("INVALID_DISPUTE_TRANSITION");
        const moved = await tx.rightsDispute.updateMany({
          where: { id: dispute.id, state: dispute.state },
          data: { state: input.to },
        });
        if (moved.count !== 1) throw new Error("INVALID_DISPUTE_TRANSITION");
        await tx.rightsDisputeEvent.create({
          data: {
            id: randomUUID(),
            disputeId: dispute.id,
            fromState: dispute.state,
            toState: input.to,
            actorRef: input.sessionActorRef,
            authority: input.sessionActorRef,
            reason: input.reason,
            occurredAt: input.occurredAt ?? new Date(),
          },
        });
        return tx.rightsDispute.findUnique({ where: { id: dispute.id }, include: { events: true } });
      });
    },
  };
}

function agreementFingerprint(
  id: string,
  claims: { id: string; version: number; versionHash: string; parties: { actorRef: string }[] }[]
) {
  return sha256Hex(
    canonicalJson({
      id,
      claims: claims.map((claim) => ({
        claimId: claim.id,
        version: claim.version,
        versionHash: claim.versionHash,
        parties: claim.parties.map((party) => party.actorRef).sort(),
      })),
    })
  );
}

function isUniqueConflict(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "P2002";
}

async function requiredClaim(client: PrismaClient, id: string) {
  const claim = await client.rightsClaim.findUnique({ where: { id } });
  if (!claim) throw new Error("UNKNOWN_CLAIM");
  return claim;
}

async function explainClaim(client: PrismaClient, claimId: string, sessionActorRef: string): Promise<never> {
  const claim = await client.rightsClaim.findUnique({ where: { id: claimId } });
  if (!claim) throw new Error("UNKNOWN_CLAIM");
  if (claim.actorRef !== sessionActorRef) throw new Error("FORBIDDEN");
  throw new Error("INVALID_CLAIM_TRANSITION");
}
