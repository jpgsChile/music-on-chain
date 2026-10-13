import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { buildSovereigntyExport } from "./export";
import { createLocalTestKeyProvider, publicKeyHex } from "./keys";
import { createRightsRepository } from "./rightsPersistence";
import type { RightsKind } from "./rights";

const STUDIO_KINDS = new Set<RightsKind>(["composition", "master", "performance", "production"]);

function assertActorRef(value: string) {
  if (!/^moc:actor:[a-zA-Z0-9:-]{8,80}$/.test(value)) throw new Error("INVALID_ACTOR");
}

/**
 * Artist Studio application service.
 * The session Actor is the only actor. Consent, agreements, and export do not settle funds.
 */
export function createStudioSovereignty(client: PrismaClient) {
  const rights = createRightsRepository(client);

  return {
    async declare(sessionActorRef: string, input: { objectKind: string; objectId: string; kind: string; statement: string }) {
      assertActorRef(sessionActorRef);
      if (!STUDIO_KINDS.has(input.kind as RightsKind)) throw new Error("INVALID_KIND");
      const statement = input.statement.trim();
      const objectId = input.objectId.trim();
      const objectKind = input.objectKind.trim();
      if (!statement || !objectId || !objectKind) throw new Error("INVALID_CLAIM");
      const existing = await client.rightsClaim.findFirst({
        where: { actorRef: sessionActorRef, objectKind, objectId, kind: input.kind, version: 1 },
      });
      if (existing) {
        if (existing.statement !== statement) throw new Error("STATEMENT_IMMUTABLE");
        if (existing.state === "DRAFT") {
          return { claim: await rights.declare(existing.id, sessionActorRef), idempotent: true };
        }
        return { claim: existing, idempotent: true };
      }
      try {
        const created = await rights.createClaim({
          id: randomUUID(),
          actorRef: sessionActorRef,
          objectKind,
          objectId,
          kind: input.kind as RightsKind,
          statement,
        });
        return { claim: await rights.declare(created.id, sessionActorRef), idempotent: false };
      } catch (error) {
        if (!isUnique(error)) throw error;
        const raced = await client.rightsClaim.findFirst({
          where: { actorRef: sessionActorRef, objectKind, objectId, kind: input.kind, version: 1 },
        });
        if (!raced || raced.statement !== statement) throw new Error("STATEMENT_IMMUTABLE");
        return { claim: raced.state === "DRAFT" ? await rights.declare(raced.id, sessionActorRef) : raced, idempotent: true };
      }
    },

    async invite(sessionActorRef: string, claimId: string, parties: string[]) {
      assertActorRef(sessionActorRef);
      const unique = [...new Set(parties.map((party) => party.trim()).filter(Boolean))];
      for (const party of unique) assertActorRef(party);
      const claim = await rights.requestConsent(claimId, sessionActorRef, unique);
      return claim;
    },

    async consent(sessionActorRef: string, claimId: string, payloadHash: string) {
      assertActorRef(sessionActorRef);
      return rights.recordConsent({ claimId, sessionActorRef, payloadHash });
    },

    async openAgreement(sessionActorRef: string, claimIds: string[]) {
      assertActorRef(sessionActorRef);
      const unique = [...new Set(claimIds)];
      if (unique.length === 0) throw new Error("AGREEMENT_CLAIMS_REQUIRED");
      const claims = await client.rightsClaim.findMany({
        where: { id: { in: unique } },
        include: { parties: true },
      });
      if (claims.length !== unique.length) throw new Error("UNKNOWN_CLAIM");
      for (const claim of claims) {
        const allowed = claim.actorRef === sessionActorRef || claim.parties.some((party) => party.actorRef === sessionActorRef);
        if (!allowed) throw new Error("FORBIDDEN");
        if (claim.state === "SUPERSEDED") throw new Error("STALE_VERSION");
        if ((claim.state !== "PENDING_CONSENT" && claim.state !== "ACCEPTED") || claim.parties.length === 0) {
          throw new Error("PARTIES_NOT_FROZEN");
        }
      }
      return rights.createAgreement(randomUUID(), unique);
    },

    async closeAgreement(sessionActorRef: string, agreementId: string) {
      assertActorRef(sessionActorRef);
      return rights.closeAgreement(agreementId, sessionActorRef);
    },

    async openDispute(sessionActorRef: string, claimId: string, reason: string) {
      assertActorRef(sessionActorRef);
      const trimmed = reason.trim();
      if (!trimmed) throw new Error("INVALID_DISPUTE");
      return rights.openDispute({ id: randomUUID(), claimId, sessionActorRef, reason: trimmed });
    },

    async overview(sessionActorRef: string) {
      assertActorRef(sessionActorRef);
      const claims = await client.rightsClaim.findMany({
        where: {
          OR: [{ actorRef: sessionActorRef }, { parties: { some: { actorRef: sessionActorRef } } }],
        },
        include: { parties: true, consents: true },
        orderBy: { createdAt: "desc" },
      });
      const claimIds = claims.map((claim) => claim.id);
      const agreements =
        claimIds.length === 0
          ? []
          : await client.rightsAgreement.findMany({
              where: { claims: { some: { claimId: { in: claimIds } } } },
              include: { claims: true },
              orderBy: { createdAt: "desc" },
            });
      const disputes =
        claimIds.length === 0
          ? []
          : await client.rightsDispute.findMany({
              where: { claimId: { in: claimIds } },
              include: { events: { orderBy: { occurredAt: "asc" } } },
              orderBy: { createdAt: "desc" },
            });
      return {
        actorRef: sessionActorRef,
        legalTitle: false as const,
        claims: claims.map(publicClaim),
        agreements: agreements.map((agreement) => ({
          id: agreement.id,
          state: agreement.state,
          versionHash: agreement.versionHash,
          legalTitle: false as const,
          claimIds: agreement.claims.map((link) => link.claimId),
        })),
        disputes: disputes.map((dispute) => ({
          id: dispute.id,
          claimId: dispute.claimId,
          openedBy: dispute.openedBy,
          state: dispute.state,
          reason: dispute.reason,
          version: dispute.version,
          settlementEffect: "NONE" as const,
          legalTitle: false as const,
          events: dispute.events.map((event) => ({
            id: event.id,
            fromState: event.fromState,
            toState: event.toState,
            actorRef: event.actorRef,
            occurredAt: event.occurredAt.toISOString(),
          })),
        })),
      };
    },

    async exportPackage(sessionActorRef: string, includeAmounts = false) {
      assertActorRef(sessionActorRef);
      const keys = studioExportKeys();
      const pkg = await buildSovereigntyExport(client, {
        actorRef: sessionActorRef,
        requesterActorRef: sessionActorRef,
        keys,
        includeAmounts,
      });
      return {
        files: pkg.files,
        legalTitle: false as const,
        trust: "INCLUDED_KEY_IS_NOT_A_TRUST_ANCHOR" as const,
        publicKey: publicKeyHex(keys.publicKey),
        includeAmounts,
      };
    },
  };
}

function publicClaim(claim: {
  id: string;
  actorRef: string;
  objectKind: string;
  objectId: string;
  kind: string;
  statement: string;
  version: number;
  state: string;
  versionHash: string;
  legalTitle: boolean;
  parties: { actorRef: string }[];
  consents: { actorRef: string; payloadHash: string; version: number }[];
}) {
  return {
    id: claim.id,
    actorRef: claim.actorRef,
    objectKind: claim.objectKind,
    objectId: claim.objectId,
    kind: claim.kind,
    statement: claim.statement,
    version: claim.version,
    state: claim.state,
    versionHash: claim.versionHash,
    legalTitle: false as const,
    parties: claim.parties.map((party) => ({ actorRef: party.actorRef })),
    consents: claim.consents.map((consent) => ({
      actorRef: consent.actorRef,
      payloadHash: consent.payloadHash,
      version: consent.version,
    })),
  };
}

let testExportKeys: ReturnType<typeof createLocalTestKeyProvider> | null = null;

/** Test-only signer. Production keeps generating an in-memory key and never reads this. */
export function setStudioExportKeyForTests(keys: ReturnType<typeof createLocalTestKeyProvider> | null) {
  if (process.env.NODE_ENV !== "test") throw new Error("TEST_ONLY");
  testExportKeys = keys;
}

function studioExportKeys() {
  if (process.env.NODE_ENV === "test" && testExportKeys) return testExportKeys;
  return createLocalTestKeyProvider("moc-studio-export");
}

function isUnique(error: unknown) {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "P2002";
}
