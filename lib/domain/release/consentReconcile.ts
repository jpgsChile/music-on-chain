/**
 * G4-B2 consent reconciliation proposal (pure).
 *
 * Maps ParticipationInvite evidence and optional RightsConsent/RightsClaim
 * lattice into a single ConsentEvidenceStatus for publishPolicy.
 *
 * Rules (aligned with D-G4-03 — ACCEPTED CTO 2026-11-05, DEV):
 * - An issued invite is NOT acceptance.
 * - Admin cannot consent on behalf of third parties.
 * - Does not invent legal consents or mutate records.
 * - Reuses classifyParticipationConsent for invite hash semantics.
 */

import {
  CONSENT_PURPOSE,
  CONSENT_VERSION,
  classifyParticipationConsent,
  type ConsentEvidenceStatus,
} from "@/lib/domain/sovereignty/consent";

export type InviteConsentSnapshot = {
  /** Invite row exists (token issued). */
  issued: boolean;
  acceptedAt: Date | string | null;
  consentPayloadHash: string | null;
  consentVersion: string | null;
  consentPurpose: string | null;
};

export type RightsConsentSnapshot = {
  payloadHash: string;
  /** RightsConsent.version (integer schema on claim consent row). */
  version: number;
  claimObjectKind: string;
  claimObjectId: string;
  claimState: string;
  /** Expected current economic payload hash for this participation. */
  matchesCurrentHash: boolean;
};

export type ConsentReconcileInput = {
  participationId: string;
  actorRef: string | null;
  isReleaseOwner: boolean;
  soloCreatorRelease: boolean;
  /** Hash of current economic terms; null if terms cannot be hashed yet. */
  currentConsentHash: string | null;
  invite: InviteConsentSnapshot | null;
  rightsConsent: RightsConsentSnapshot | null;
  /**
   * Durable self-consent for the release owner (solo or multi).
   * Must already exist as evidence supplied by the caller — never invented here.
   */
  ownerSelfConsent?: {
    payloadHash: string;
    consentedAt: Date | string;
    matchesCurrentHash: boolean;
  } | null;
  /**
   * If true, an administrator asserted consent for this participant.
   * Always rejected for non-owners (and never upgrades status).
   */
  adminProxyConsentClaimed?: boolean;
};

export type ConsentReconcileResult = {
  participationId: string;
  status: ConsentEvidenceStatus;
  /** Which evidence branch prevailed. */
  source: "invite" | "rights_consent" | "owner_self" | "none" | "conflict";
  /** Eligible for publish under proposed D-G4-03 (VERIFIED only). */
  publishEligible: boolean;
  adminProxyRejected: boolean;
  notes: string[];
};

function inviteBranch(input: ConsentReconcileInput): ConsentEvidenceStatus {
  const invite = input.invite;
  if (!invite || !invite.issued) {
    return classifyParticipationConsent({
      actorRef: input.actorRef,
      acceptedAt: null,
      storedHash: null,
      currentHash: input.currentConsentHash,
    });
  }

  // Issued but not accepted → ABSENT (never treat issuance as consent)
  if (!invite.acceptedAt) {
    return "ABSENT";
  }

  if (
    invite.consentVersion &&
    invite.consentVersion !== CONSENT_VERSION
  ) {
    return "STALE";
  }
  if (
    invite.consentPurpose &&
    invite.consentPurpose !== CONSENT_PURPOSE
  ) {
    return "STALE";
  }

  return classifyParticipationConsent({
    actorRef: input.actorRef,
    acceptedAt: invite.acceptedAt,
    storedHash: invite.consentPayloadHash,
    currentHash: input.currentConsentHash,
  });
}

function rightsBranch(input: ConsentReconcileInput): ConsentEvidenceStatus | null {
  const rc = input.rightsConsent;
  if (!rc) return null;
  if (rc.claimState === "revoked" || rc.claimState === "disputed") return "STALE";
  if (!input.actorRef) return "ABSENT";
  if (!rc.matchesCurrentHash) return "STALE";
  if (!input.currentConsentHash) return "STALE";
  if (rc.payloadHash !== input.currentConsentHash) return "STALE";
  return "VERIFIED";
}

/**
 * Reconcile invite + RightsConsent into one status.
 * Prefer VERIFIED from either source; conflicting VERIFIED hashes → conflict/STALE.
 * Never upgrades ABSENT via admin proxy.
 */
export function reconcileParticipantConsent(
  input: ConsentReconcileInput
): ConsentReconcileResult {
  const notes: string[] = [];
  const adminProxyRejected = Boolean(
    input.adminProxyConsentClaimed && !input.isReleaseOwner
  );
  if (adminProxyRejected) {
    notes.push("admin_proxy_forbidden");
  }
  if (input.adminProxyConsentClaimed && input.isReleaseOwner) {
    notes.push("owner_self_proxy_ignored");
  }

  const fromInvite = inviteBranch(input);
  const fromRights = rightsBranch(input);
  const fromSelf =
    input.isReleaseOwner &&
    input.ownerSelfConsent &&
    input.ownerSelfConsent.matchesCurrentHash &&
    input.currentConsentHash &&
    input.ownerSelfConsent.payloadHash === input.currentConsentHash
      ? ("VERIFIED" as const)
      : null;

  if (input.invite?.issued && !input.invite.acceptedAt) {
    notes.push("invite_issued_not_accepted");
  }

  let status: ConsentEvidenceStatus;
  let source: ConsentReconcileResult["source"];

  if (fromSelf === "VERIFIED") {
    status = "VERIFIED";
    source = "owner_self";
    notes.push("owner_self_consent_verified");
  } else if (fromInvite === "VERIFIED" && fromRights === "VERIFIED") {
    status = "VERIFIED";
    source = "invite";
    notes.push("invite_and_rights_verified");
  } else if (fromInvite === "VERIFIED") {
    status = "VERIFIED";
    source = "invite";
  } else if (fromRights === "VERIFIED") {
    status = "VERIFIED";
    source = "rights_consent";
  } else if (fromInvite === "LEGACY_UNVERIFIED" || fromRights === "LEGACY_UNVERIFIED") {
    status = "LEGACY_UNVERIFIED";
    source = fromInvite === "LEGACY_UNVERIFIED" ? "invite" : "rights_consent";
    notes.push("legacy_accept_without_hash");
  } else if (fromInvite === "STALE" || fromRights === "STALE") {
    status = "STALE";
    source =
      fromInvite === "STALE" && fromRights === "STALE"
        ? "conflict"
        : fromInvite === "STALE"
          ? "invite"
          : "rights_consent";
  } else {
    status = "ABSENT";
    source = "none";
  }

  // Solo owner convenience note — does not invent VERIFIED
  if (input.soloCreatorRelease && input.isReleaseOwner && status === "ABSENT") {
    notes.push("solo_owner_requires_self_verified_evidence");
  }

  const publishEligible = status === "VERIFIED" && !adminProxyRejected;

  return {
    participationId: input.participationId,
    status,
    source,
    publishEligible,
    adminProxyRejected,
    notes,
  };
}

export function reconcileReleaseConsents(
  rows: ConsentReconcileInput[]
): ConsentReconcileResult[] {
  return rows.map(reconcileParticipantConsent);
}
