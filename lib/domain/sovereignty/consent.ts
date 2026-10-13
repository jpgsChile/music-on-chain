import { percentToBps } from "@/lib/domain/economics/shareBps";
import { canonicalJson, sha256Hex } from "./canonical";

/** Schema version of the economic-participation consent payload. Not a copyright version. */
export const CONSENT_VERSION = "1";
export const CONSENT_PURPOSE = "economic_participation";
export const CONSENT_OBJECT_KIND = "music_release";

export type ParticipationConsentPayload = {
  participationId: string;
  actorRef: string;
  role: string;
  bps: string;
  objectKind: typeof CONSENT_OBJECT_KIND;
  objectId: string;
  version: typeof CONSENT_VERSION;
  purpose: typeof CONSENT_PURPOSE;
};

export type ConsentEvidenceStatus = "VERIFIED" | "LEGACY_UNVERIFIED" | "STALE" | "ABSENT";

export function buildParticipationConsentPayload(input: {
  participationId: string;
  actorRef: string;
  role: string;
  revenueSharePercent: number;
  releaseId: string;
}): ParticipationConsentPayload {
  return {
    participationId: input.participationId,
    actorRef: input.actorRef,
    role: input.role,
    bps: String(percentToBps(input.revenueSharePercent)),
    objectKind: CONSENT_OBJECT_KIND,
    objectId: input.releaseId,
    version: CONSENT_VERSION,
    purpose: CONSENT_PURPOSE,
  };
}

export function participationConsentHash(payload: ParticipationConsentPayload): string {
  return sha256Hex(canonicalJson(payload));
}

/**
 * Historical accepts have no stored hash. This classifier does not invent one.
 * A stored hash that no longer matches the current terms is stale, not a new consent.
 */
export function classifyParticipationConsent(input: {
  actorRef: string | null;
  acceptedAt: Date | string | null;
  storedHash: string | null;
  currentHash: string | null;
}): ConsentEvidenceStatus {
  const accepted = Boolean(input.acceptedAt) && Boolean(input.actorRef);
  if (!accepted && !input.storedHash) return "ABSENT";
  if (accepted && !input.storedHash) return "LEGACY_UNVERIFIED";
  if (input.storedHash && input.currentHash && input.storedHash === input.currentHash) {
    return "VERIFIED";
  }
  if (input.storedHash && input.currentHash && input.storedHash !== input.currentHash) {
    return "STALE";
  }
  if (input.storedHash) return "STALE";
  return "ABSENT";
}
