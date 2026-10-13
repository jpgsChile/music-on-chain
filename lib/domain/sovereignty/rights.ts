import { canonicalJson, sha256Hex } from "./canonical";

/**
 * Local rights contracts. A claim is an attributable assertion.
 * An accepted agreement is not legal title and does not rewrite entitlements.
 * Disputes do not touch settlement.
 */

export type ClaimState =
  | "DRAFT"
  | "DECLARED"
  | "PENDING_CONSENT"
  | "ACCEPTED"
  | "REJECTED"
  | "DISPUTED"
  | "SUPERSEDED";

export type DisputeState =
  | "OPEN"
  | "UNDER_REVIEW"
  | "AWAITING_PARTIES"
  | "RESOLVED"
  | "CLOSED_UNRESOLVED"
  | "APPEALED";

export type RightsKind =
  | "composition"
  | "master"
  | "performance"
  | "production"
  | "license"
  | "economic_participation"
  | "legal_right";

export type RightsClaim = {
  id: string;
  actorRef: string;
  objectKind: string;
  objectId: string;
  kind: RightsKind;
  statement: string;
  version: number;
  state: ClaimState;
  versionHash: string;
  parties: string[];
  consents: { actorRef: string; payloadHash: string }[];
  legalTitle: false;
};

export type RightsAgreement = {
  id: string;
  claimIds: string[];
  versionHash: string;
  state: "PENDING_CONSENT" | "ACCEPTED" | "REJECTED" | "SUPERSEDED";
  legalTitle: false;
};

export type RightsDispute = {
  id: string;
  claimId: string;
  openedBy: string;
  state: DisputeState;
  settlementEffect: "NONE";
};

export type FrozenEntitlement = {
  id: string;
  units: string;
  shareBps: number;
};

type ConsentInput = { claimId: string; actorRef: string; payloadHash: string };

export type RightsVersionInput = Pick<
  RightsClaim,
  "id" | "actorRef" | "objectKind" | "objectId" | "kind" | "statement" | "version"
>;

/** Canonical hash of one claim version. A later version is a different hash. */
export function rightsVersionHash(claim: RightsVersionInput): string {
  return sha256Hex(
    canonicalJson({
      id: claim.id,
      actorRef: claim.actorRef,
      objectKind: claim.objectKind,
      objectId: claim.objectId,
      kind: claim.kind,
      statement: claim.statement,
      version: String(claim.version),
    })
  );
}

export function createRightsLedger() {
  const claims = new Map<string, RightsClaim>();
  const agreements = new Map<string, RightsAgreement>();
  const disputes = new Map<string, RightsDispute>();
  const frozen = new Map<string, FrozenEntitlement>();

  function hashClaim(claim: RightsVersionInput) {
    return rightsVersionHash(claim);
  }

  return {
    createClaim(input: {
      id: string;
      actorRef: string;
      objectKind: string;
      objectId: string;
      kind: RightsKind;
      statement: string;
    }): RightsClaim {
      const claim: RightsClaim = {
        ...input,
        version: 1,
        state: "DRAFT",
        versionHash: "",
        parties: [],
        consents: [],
        legalTitle: false,
      };
      claim.versionHash = hashClaim(claim);
      claims.set(claim.id, claim);
      return claim;
    },

    declare(id: string, actorRef: string): RightsClaim {
      const claim = requiredClaim(claims, id);
      if (claim.actorRef !== actorRef) throw new Error("FORBIDDEN");
      if (claim.state !== "DRAFT") throw new Error("INVALID_CLAIM_TRANSITION");
      claim.state = "DECLARED";
      return claim;
    },

    requestConsent(id: string, parties: string[]): RightsClaim {
      const claim = requiredClaim(claims, id);
      if (claim.state !== "DECLARED") throw new Error("INVALID_CLAIM_TRANSITION");
      if (parties.length === 0) throw new Error("CONSENT_PARTIES_REQUIRED");
      claim.parties = [...new Set(parties)];
      claim.state = "PENDING_CONSENT";
      return claim;
    },

    recordConsent(input: ConsentInput): RightsClaim {
      const claim = requiredClaim(claims, input.claimId);
      if (claim.state !== "PENDING_CONSENT" && claim.state !== "ACCEPTED") {
        throw new Error("INVALID_CLAIM_TRANSITION");
      }
      if (!claim.parties.includes(input.actorRef)) throw new Error("FORBIDDEN");
      if (input.payloadHash !== claim.versionHash) throw new Error("CONSENT_VERSION_MISMATCH");
      const existing = claim.consents.find((row) => row.actorRef === input.actorRef);
      if (existing) {
        if (existing.payloadHash === input.payloadHash) return claim;
        throw new Error("CONSENT_VERSION_MISMATCH");
      }
      claim.consents.push({ actorRef: input.actorRef, payloadHash: input.payloadHash });
      if (claim.parties.every((party) => claim.consents.some((row) => row.actorRef === party))) {
        claim.state = "ACCEPTED";
      }
      return claim;
    },

    reject(id: string, actorRef: string): RightsClaim {
      const claim = requiredClaim(claims, id);
      if (!claim.parties.includes(actorRef) && claim.actorRef !== actorRef) throw new Error("FORBIDDEN");
      if (claim.state !== "PENDING_CONSENT") throw new Error("INVALID_CLAIM_TRANSITION");
      claim.state = "REJECTED";
      return claim;
    },

    supersede(id: string, actorRef: string, statement: string): RightsClaim {
      const previous = requiredClaim(claims, id);
      if (previous.actorRef !== actorRef) throw new Error("FORBIDDEN");
      if (previous.state !== "ACCEPTED" && previous.state !== "DECLARED") {
        throw new Error("INVALID_CLAIM_TRANSITION");
      }
      previous.state = "SUPERSEDED";
      const nextId = `${previous.id}:v${previous.version + 1}`;
      const next: RightsClaim = {
        ...previous,
        id: nextId,
        statement,
        version: previous.version + 1,
        state: "DECLARED",
        parties: [],
        consents: [],
        legalTitle: false,
        versionHash: "",
      };
      next.versionHash = hashClaim(next);
      claims.set(next.id, next);
      return next;
    },

    createAgreement(id: string, claimIds: string[]): RightsAgreement {
      if (claimIds.length === 0) throw new Error("AGREEMENT_CLAIMS_REQUIRED");
      const selected = claimIds.map((claimId) => requiredClaim(claims, claimId));
      const agreement: RightsAgreement = {
        id,
        claimIds: [...claimIds],
        versionHash: sha256Hex(canonicalJson({ id, claimIds, hashes: selected.map((claim) => claim.versionHash) })),
        state: selected.every((claim) => claim.state === "ACCEPTED") ? "ACCEPTED" : "PENDING_CONSENT",
        legalTitle: false,
      };
      agreements.set(id, agreement);
      return agreement;
    },

    /** Unaccepted agreements cannot enable a rule. This MVP does not enable one even after acceptance. */
    economicRule(agreementId: string): never {
      const agreement = agreements.get(agreementId);
      if (!agreement || agreement.state !== "ACCEPTED") throw new Error("AGREEMENT_NOT_ACCEPTED");
      throw new Error("ECONOMIC_RULE_NOT_ENABLED");
    },

    openDispute(input: { id: string; claimId: string; openedBy: string }): RightsDispute {
      const claim = requiredClaim(claims, input.claimId);
      const allowed = claim.actorRef === input.openedBy || claim.parties.includes(input.openedBy);
      if (!allowed) throw new Error("FORBIDDEN");
      if (claim.state === "DRAFT" || claim.state === "SUPERSEDED") throw new Error("INVALID_CLAIM_TRANSITION");
      claim.state = "DISPUTED";
      const dispute: RightsDispute = {
        id: input.id,
        claimId: input.claimId,
        openedBy: input.openedBy,
        state: "OPEN",
        settlementEffect: "NONE",
      };
      disputes.set(dispute.id, dispute);
      return dispute;
    },

    reviewDispute(id: string): RightsDispute {
      return moveDispute(disputes, id, "OPEN", "UNDER_REVIEW");
    },

    awaitParties(id: string): RightsDispute {
      return moveDispute(disputes, id, "UNDER_REVIEW", "AWAITING_PARTIES");
    },

    resolveDispute(id: string): RightsDispute {
      const dispute = disputes.get(id);
      if (!dispute || (dispute.state !== "UNDER_REVIEW" && dispute.state !== "AWAITING_PARTIES")) {
        throw new Error("INVALID_DISPUTE_TRANSITION");
      }
      dispute.state = "RESOLVED";
      return dispute;
    },

    closeUnresolved(id: string): RightsDispute {
      const dispute = disputes.get(id);
      if (!dispute || dispute.state === "RESOLVED") throw new Error("INVALID_DISPUTE_TRANSITION");
      dispute.state = "CLOSED_UNRESOLVED";
      return dispute;
    },

    appeal(id: string): RightsDispute {
      return moveDispute(disputes, id, "RESOLVED", "APPEALED");
    },

    freezeEntitlement(row: FrozenEntitlement): FrozenEntitlement {
      frozen.set(row.id, { ...row });
      return { ...row };
    },

    rewriteEntitlement(id: string): never {
      if (!frozen.has(id)) throw new Error("UNKNOWN_ENTITLEMENT");
      throw new Error("ENTITLEMENT_IMMUTABLE");
    },

    participationIsNotTitle(): never {
      throw new Error("PARTICIPATION_IS_NOT_TITLE");
    },
  };
}

function requiredClaim(claims: Map<string, RightsClaim>, id: string): RightsClaim {
  const claim = claims.get(id);
  if (!claim) throw new Error("UNKNOWN_CLAIM");
  return claim;
}

function moveDispute(
  disputes: Map<string, RightsDispute>,
  id: string,
  from: DisputeState,
  to: DisputeState
): RightsDispute {
  const dispute = disputes.get(id);
  if (!dispute || dispute.state !== from) throw new Error("INVALID_DISPUTE_TRANSITION");
  dispute.state = to;
  return dispute;
}
