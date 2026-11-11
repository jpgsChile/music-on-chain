/**
 * G4-B2/B5 publish policy — pure evaluator (no Prisma / R2 / Next.js).
 *
 * D-G4-01…07 are ACCEPTED (CTO 2026-11-05, DEV). Domain evaluation runs by default.
 * HTTP publish for end users remains a separate gate (publishActivation).
 */

import { exactPercentToBps } from "./bpsExact";
import type { ConsentEvidenceStatus } from "@/lib/domain/sovereignty/consent";

/** Formal decision status — ACCEPTED by CTO 2026-11-05 (DEV scope). */
export const D_G4_DECISION_STATUS = "ACCEPTED" as const;

export function areDG4DecisionsAccepted(): boolean {
  return D_G4_DECISION_STATUS === "ACCEPTED";
}

export type DG4DecisionId =
  | "D-G4-01"
  | "D-G4-02"
  | "D-G4-03"
  | "D-G4-04"
  | "D-G4-05"
  | "D-G4-06"
  | "D-G4-07";

export type PublishPolicyMediaRef = {
  id: string;
  mediaKind: string;
  uploadStatus: string;
  artistProfileId: string;
  deletedAt?: Date | string | null;
};

export type PublishPolicyTrack = {
  id: string;
  masterMediaAssetId: string | null;
  previewMediaAssetId: string | null;
  master: PublishPolicyMediaRef | null;
  preview: PublishPolicyMediaRef | null;
};

export type PublishPolicyParticipation = {
  id: string;
  actorRef: string | null;
  revenueSharePercent: number;
  revenueShareBps: number | null;
  /** Pre-reconciled consent status for this participant (see consentReconcile). */
  consentStatus: ConsentEvidenceStatus;
  /** True when this row is the release owner / admin participant. */
  isReleaseOwner: boolean;
  /** True if an admin claimed to consent on behalf of this third party. */
  adminProxyConsentClaimed?: boolean;
};

export type PublishPolicyInput = {
  actorRef: string;
  /** Profile already authorized via requireProfileAdmin (caller responsibility). */
  authorizedArtistProfileId: string;
  release: {
    id: string;
    status: string;
    actorRef: string;
    artistProfileId: string | null;
    version: number;
    soloCreator: boolean;
  };
  tracks: PublishPolicyTrack[];
  participations: PublishPolicyParticipation[];
};

export type PublishDenialCode =
  | "DECISION_GATE_INACTIVE"
  | "NOT_AUTHORIZED"
  | "PROFILE_OWNERSHIP_UNRESOLVED"
  | "NOT_DRAFT"
  | "ALREADY_PUBLISHED"
  | "NO_TRACKS"
  | "MASTER_MISSING"
  | "MASTER_NOT_READY"
  | "MASTER_WRONG_KIND"
  | "MASTER_CROSS_PROFILE"
  | "PREVIEW_MISSING"
  | "PREVIEW_NOT_READY"
  | "PREVIEW_WRONG_KIND"
  | "PREVIEW_CROSS_PROFILE"
  | "SPLITS_BPS_INCOMPLETE"
  | "SPLITS_BPS_NOT_10000"
  | "SPLITS_FLOAT_NON_EXACT"
  | "CONSENT_ABSENT"
  | "CONSENT_STALE"
  | "CONSENT_LEGACY_UNVERIFIED"
  | "CONSENT_ADMIN_PROXY_FORBIDDEN"
  | "PUBLISHED_IMMUTABLE";

export type PublishDenial = {
  code: PublishDenialCode;
  trackId?: string;
  participationId?: string;
  decisionId?: DG4DecisionId;
  detail?: string;
};

export type PublishPolicyResult =
  | { ok: true; releaseId: string; version: number }
  | { ok: false; denials: PublishDenial[] };

export type EvaluatePublishPolicyOptions = {
  /**
   * Legacy test flag. When decisions are ACCEPTED, evaluation runs by default.
   * When false and decisions are not ACCEPTED, returns DECISION_GATE_INACTIVE.
   */
  activateProposedRules?: boolean;
};

function mediaReady(
  asset: PublishPolicyMediaRef | null,
  expectedKind: "MASTER" | "PREVIEW",
  profileId: string
): PublishDenialCode | null {
  if (!asset) return expectedKind === "MASTER" ? "MASTER_MISSING" : "PREVIEW_MISSING";
  if (asset.deletedAt) return expectedKind === "MASTER" ? "MASTER_MISSING" : "PREVIEW_MISSING";
  if (asset.artistProfileId !== profileId) {
    return expectedKind === "MASTER" ? "MASTER_CROSS_PROFILE" : "PREVIEW_CROSS_PROFILE";
  }
  if (asset.mediaKind !== expectedKind) {
    return expectedKind === "MASTER" ? "MASTER_WRONG_KIND" : "PREVIEW_WRONG_KIND";
  }
  if (asset.uploadStatus !== "READY") {
    return expectedKind === "MASTER" ? "MASTER_NOT_READY" : "PREVIEW_NOT_READY";
  }
  return null;
}

/**
 * Pure publish readiness evaluation.
 * Side-effect free. Does not write DB, mint, or grant MASTER URLs.
 */
export function evaluatePublishPolicy(
  input: PublishPolicyInput,
  options: EvaluatePublishPolicyOptions = {}
): PublishPolicyResult {
  const rulesActive = areDG4DecisionsAccepted() || options.activateProposedRules === true;
  if (!rulesActive) {
    return {
      ok: false,
      denials: [
        {
          code: "DECISION_GATE_INACTIVE",
          detail: `D-G4-01…07 status=${D_G4_DECISION_STATUS}; refuse evaluation`,
        },
      ],
    };
  }

  const denials: PublishDenial[] = [];
  const profileId = input.authorizedArtistProfileId?.trim() ?? "";
  const actorRef = input.actorRef?.trim() ?? "";
  const release = input.release;

  if (!profileId || !actorRef) {
    denials.push({ code: "NOT_AUTHORIZED", decisionId: "D-G4-06" });
  } else if (release.actorRef !== actorRef) {
    denials.push({ code: "NOT_AUTHORIZED", decisionId: "D-G4-06" });
  }

  if (!release.artistProfileId) {
    denials.push({
      code: "PROFILE_OWNERSHIP_UNRESOLVED",
      decisionId: "D-G4-06",
      detail: "artistProfileId null — no unambiguous ownership",
    });
  } else if (release.artistProfileId !== profileId) {
    denials.push({ code: "NOT_AUTHORIZED", decisionId: "D-G4-06" });
  }

  if (release.status === "PUBLISHED") {
    denials.push({ code: "ALREADY_PUBLISHED", decisionId: "D-G4-05" });
    denials.push({ code: "PUBLISHED_IMMUTABLE", decisionId: "D-G4-05" });
  } else if (release.status !== "DRAFT") {
    denials.push({ code: "NOT_DRAFT", decisionId: "D-G4-05", detail: release.status });
  }

  if (!input.tracks.length) {
    denials.push({ code: "NO_TRACKS" });
  }

  for (const track of input.tracks) {
    const masterRef = track.master;
    const previewRef = track.preview;

    if (!track.masterMediaAssetId || !masterRef) {
      denials.push({ code: "MASTER_MISSING", trackId: track.id, decisionId: "D-G4-01" });
    } else {
      const code = mediaReady(masterRef, "MASTER", profileId);
      if (code) denials.push({ code, trackId: track.id, decisionId: "D-G4-01" });
    }

    if (!track.previewMediaAssetId || !previewRef) {
      denials.push({ code: "PREVIEW_MISSING", trackId: track.id, decisionId: "D-G4-02" });
    } else {
      const code = mediaReady(previewRef, "PREVIEW", profileId);
      if (code) denials.push({ code, trackId: track.id, decisionId: "D-G4-02" });
    }
  }

  // Splits (D-G4-04)
  let bpsSum = 0;
  let bpsComplete = true;
  for (const p of input.participations) {
    let bps = p.revenueShareBps;
    if (bps == null) {
      const exact = exactPercentToBps(p.revenueSharePercent);
      if (exact == null) {
        bpsComplete = false;
        denials.push({
          code: "SPLITS_FLOAT_NON_EXACT",
          participationId: p.id,
          decisionId: "D-G4-04",
        });
        continue;
      }
      bps = exact;
    }
    if (!Number.isInteger(bps) || bps < 0) {
      bpsComplete = false;
      denials.push({
        code: "SPLITS_BPS_INCOMPLETE",
        participationId: p.id,
        decisionId: "D-G4-04",
      });
      continue;
    }
    bpsSum += bps;
  }

  if (input.participations.length === 0) {
    denials.push({ code: "SPLITS_BPS_INCOMPLETE", decisionId: "D-G4-04" });
  } else if (bpsComplete && bpsSum !== 10_000) {
    denials.push({
      code: "SPLITS_BPS_NOT_10000",
      decisionId: "D-G4-04",
      detail: `sum=${bpsSum}`,
    });
  }

  // Consent (D-G4-03)
  for (const p of input.participations) {
    if (p.adminProxyConsentClaimed && !p.isReleaseOwner) {
      denials.push({
        code: "CONSENT_ADMIN_PROXY_FORBIDDEN",
        participationId: p.id,
        decisionId: "D-G4-03",
      });
      continue;
    }

    // Solo creator owner may self-consent when VERIFIED
    if (release.soloCreator && p.isReleaseOwner) {
      if (p.consentStatus === "VERIFIED") continue;
      if (p.consentStatus === "ABSENT") {
        denials.push({ code: "CONSENT_ABSENT", participationId: p.id, decisionId: "D-G4-03" });
      } else if (p.consentStatus === "STALE") {
        denials.push({ code: "CONSENT_STALE", participationId: p.id, decisionId: "D-G4-03" });
      } else if (p.consentStatus === "LEGACY_UNVERIFIED") {
        denials.push({
          code: "CONSENT_LEGACY_UNVERIFIED",
          participationId: p.id,
          decisionId: "D-G4-03",
        });
      }
      continue;
    }

    // Third parties: never admin-proxy; require VERIFIED
    if (p.isReleaseOwner && !release.soloCreator) {
      // Owner on multi-party still needs verifiable self evidence
      if (p.consentStatus !== "VERIFIED") {
        mapConsentDenial(denials, p);
      }
      continue;
    }

    if (p.consentStatus !== "VERIFIED") {
      mapConsentDenial(denials, p);
    }
  }

  if (denials.length) return { ok: false, denials };
  return { ok: true, releaseId: release.id, version: release.version };
}

function mapConsentDenial(denials: PublishDenial[], p: PublishPolicyParticipation) {
  if (p.consentStatus === "ABSENT") {
    denials.push({ code: "CONSENT_ABSENT", participationId: p.id, decisionId: "D-G4-03" });
  } else if (p.consentStatus === "STALE") {
    denials.push({ code: "CONSENT_STALE", participationId: p.id, decisionId: "D-G4-03" });
  } else if (p.consentStatus === "LEGACY_UNVERIFIED") {
    denials.push({
      code: "CONSENT_LEGACY_UNVERIFIED",
      participationId: p.id,
      decisionId: "D-G4-03",
    });
  }
}

/** Helper for immutability checks outside publish (PATCH guards). */
export function evaluatePublishedImmutability(status: string): PublishPolicyResult {
  if (status === "PUBLISHED") {
    return {
      ok: false,
      denials: [{ code: "PUBLISHED_IMMUTABLE", decisionId: "D-G4-05" }],
    };
  }
  return { ok: true, releaseId: "", version: 0 };
}
