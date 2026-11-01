import { getAddress } from "viem";
import {
  payableQuoteFromRelease,
  type ReleaseEconomicsSource,
} from "@/lib/domain/payments/pilot/publication";
import type { ServerReleaseQuote } from "@/lib/domain/payments/pilot/order";
import { BASE_SEPOLIA_USDC_OBSERVATION } from "./usdcObservation";

export type SepoliaDraftQuote = ServerReleaseQuote & {
  submission: "BLOCKED";
  privySession: "NOT_VALIDATED";
  consentInvented: false;
};

/**
 * A consented server release can be restated as a Base Sepolia draft.
 * The local harness quote stays on chain 31337. This draft cannot be submitted.
 */
export function draftSepoliaQuoteFromConsentedRelease(source: ReleaseEconomicsSource): SepoliaDraftQuote {
  const local = payableQuoteFromRelease(source);
  if (local.chainId !== 31337) throw new Error("LOCAL_QUOTE_CHAIN_UNEXPECTED");
  return {
    ...local,
    chainId: BASE_SEPOLIA_USDC_OBSERVATION.chainId,
    token: getAddress(BASE_SEPOLIA_USDC_OBSERVATION.proxy),
    submission: "BLOCKED",
    privySession: "NOT_VALIDATED",
    consentInvented: false,
  };
}
