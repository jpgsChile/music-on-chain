import { percentToBps } from "@/lib/domain/economics/shareBps";
import { exactPercentToBps } from "@/lib/domain/release/bpsExact";
import { canonicalJson, sha256Hex } from "./canonical";

/** Schema version of the economic-participation consent payload. Not a copyright version. */
export const CONSENT_VERSION = "2";
export const CONSENT_PURPOSE = "economic_participation";
export const CONSENT_OBJECT_KIND = "music_release";

/** Server-defined owner self-consent declaration. Clients must echo this id; hashes are not proof. */
export const OWNER_SELF_CONSENT_STATEMENT_ID = "moc.g4.economic_participation.owner_self.v1";

/** Collaborator accept via invite binding. */
export const INVITE_ACCEPT_STATEMENT_ID = "moc.g4.economic_participation.invite_accept.v1";

export type ParticipationConsentPayload = {
  participationId: string;
  actorRef: string;
  role: string;
  bps: string;
  objectKind: typeof CONSENT_OBJECT_KIND;
  objectId: string;
  releaseVersion: number;
  version: typeof CONSENT_VERSION;
  purpose: typeof CONSENT_PURPOSE;
};

export type ConsentEvidenceStatus = "VERIFIED" | "LEGACY_UNVERIFIED" | "STALE" | "ABSENT";

export function resolveParticipationBps(input: {
  revenueSharePercent: number;
  revenueShareBps?: number | null;
}): number {
  if (input.revenueShareBps != null) {
    if (!Number.isInteger(input.revenueShareBps) || input.revenueShareBps < 0) {
      throw new Error("INVALID_SHARE_BPS");
    }
    return input.revenueShareBps;
  }
  const exact = exactPercentToBps(input.revenueSharePercent);
  if (exact != null) return exact;
  return percentToBps(input.revenueSharePercent);
}

export function buildParticipationConsentPayload(input: {
  participationId: string;
  actorRef: string;
  role: string;
  revenueSharePercent: number;
  revenueShareBps?: number | null;
  releaseId: string;
  releaseVersion: number;
}): ParticipationConsentPayload {
  const bps = resolveParticipationBps({
    revenueSharePercent: input.revenueSharePercent,
    revenueShareBps: input.revenueShareBps,
  });
  return {
    participationId: input.participationId,
    actorRef: input.actorRef,
    role: input.role,
    bps: String(bps),
    objectKind: CONSENT_OBJECT_KIND,
    objectId: input.releaseId,
    releaseVersion: input.releaseVersion,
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
