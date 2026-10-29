import { MOC_PRODUCT_FEE_POLICY_V2 } from "@/lib/domain/economics/policy";
import { PROTECTED_ASSETS } from "./contentAccess";
import { LOCAL_REFERENCE_RELEASE_ID } from "./localGuard";
import type { PilotParticipant, ServerReleaseQuote } from "./order";

export type ReleaseParticipantSource = {
  actorRef: string | null;
  revenueSharePercent: number;
  wallet: string | null;
  invite: { acceptedAt: Date | string | null; consentPayloadHash: string | null } | null;
};

/** Server record. Consent is copied from an accepted invite hash, never invented. */
export type ReleaseEconomicsSource = {
  releaseId: string;
  workId: string;
  bandId: string;
  title: string;
  artistActorRef: string;
  priceUsdc: number;
  protectedAssetId: string;
  treasuryActorRef: string;
  treasuryWallet: string | null;
  participants: ReleaseParticipantSource[];
};

const publications = new Map<string, ServerReleaseQuote>();

export function payableQuoteFromRelease(source: ReleaseEconomicsSource): ServerReleaseQuote {
  if (!Number.isInteger(source.priceUsdc) || source.priceUsdc <= 0) throw new Error("PRICE_INVALID");
  if (!PROTECTED_ASSETS[source.protectedAssetId]) throw new Error("UNKNOWN_ASSET");
  if (!source.artistActorRef.startsWith("moc:actor:")) throw new Error("PARTICIPANT_ACTOR_INVALID");
  if (source.participants.length === 0) throw new Error("PARTICIPATIONS_INCOMPLETE");
  const participants: PilotParticipant[] = source.participants.map((row) => {
    const share = row.revenueSharePercent * 100;
    if (!Number.isInteger(share) || share <= 0) throw new Error("PARTICIPATIONS_INCOMPLETE");
    const granted = Boolean(row.actorRef && row.invite?.acceptedAt && row.invite.consentPayloadHash);
    return {
      actorRef: row.actorRef ?? "",
      wallet: row.wallet,
      poolBps: share,
      consent: granted ? "granted" : "missing",
    };
  });
  if (participants.some((row) => row.consent !== "granted")) throw new Error("CONSENT_MISSING");
  return {
    releaseId: source.releaseId,
    workId: source.workId,
    bandId: source.bandId,
    title: source.title,
    artistActorRef: source.artistActorRef,
    priceMinor: BigInt(source.priceUsdc) * 1_000_000n,
    decimals: 6,
    chainId: 31337,
    token: "0x0000000000000000000000000000000000000001",
    policy: MOC_PRODUCT_FEE_POLICY_V2,
    policyScope: "current-sales",
    participants,
    treasuryActorRef: source.treasuryActorRef,
    treasuryWallet: source.treasuryWallet,
    protectedAssetId: source.protectedAssetId,
  };
}

export function rememberLocalPublication(source: ReleaseEconomicsSource): ServerReleaseQuote {
  if (source.releaseId === LOCAL_REFERENCE_RELEASE_ID) throw new Error("RELEASE_RESERVED");
  const quote = payableQuoteFromRelease(source);
  publications.set(quote.releaseId, quote);
  return quote;
}

export function localPublicationQuote(releaseId: string): ServerReleaseQuote | null {
  return publications.get(releaseId) ?? null;
}

export function resetLocalPublicationsForTests(): void {
  publications.clear();
}
