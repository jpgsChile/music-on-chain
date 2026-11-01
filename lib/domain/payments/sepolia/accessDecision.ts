import { getAddress } from "viem";
import type { CheckoutState } from "./checkoutMachine";
import { masterAccessFromBrowserMark } from "@/lib/domain/payments/pilot/library";

export type PersistedAccessInput = {
  scope: "LOCAL_MACHINE" | "PUBLIC_CHECKOUT" | "BASE_SEPOLIA";
  checkoutStatus: CheckoutState;
  reconciliationStatus: string;
  accessStatus: string;
  buyerActorRef: string;
  requesterActorRef: string;
  sessionActive: boolean;
  browserMark: boolean;
  fundingVerified: boolean;
  accountingRecognized: boolean;
};

export type PersistedAccessDecision =
  | { granted: false; playback: "hidden"; reason: string; browserMarkIgnored: true }
  | {
      granted: true;
      playback: "authorized";
      reason: "LOCAL_MACHINE_ACCESS";
      scope: "LOCAL_MACHINE_NOT_BASE_SEPOLIA";
      browserMarkIgnored: true;
      fundingVerified: false;
      accountingRecognized: false;
    };

/**
 * A persisted order authorizes playback only inside the local state machine,
 * after reconciliation, for the same signed-in actor.
 * localStorage and a Base Sepolia flag do not unlock a master.
 */
export function decidePersistedMasterAccess(input: PersistedAccessInput): PersistedAccessDecision {
  const browserMarkIgnored = true;
  if (masterAccessFromBrowserMark() !== false) {
    return { granted: false, playback: "hidden", reason: "BROWSER_MARK_BYPASS", browserMarkIgnored };
  }
  if (input.scope !== "LOCAL_MACHINE") {
    return { granted: false, playback: "hidden", reason: "CHECKOUT_NOT_ACTIVATED", browserMarkIgnored };
  }
  if (!input.sessionActive) {
    return { granted: false, playback: "hidden", reason: "SESSION_REVOKED", browserMarkIgnored };
  }
  if (input.requesterActorRef !== input.buyerActorRef) {
    return { granted: false, playback: "hidden", reason: "ACTOR_MISMATCH", browserMarkIgnored };
  }
  if (input.fundingVerified || input.accountingRecognized) {
    return { granted: false, playback: "hidden", reason: "PRODUCTIVE_RECOGNITION_FORBIDDEN", browserMarkIgnored };
  }
  if (input.browserMark) {
    return { granted: false, playback: "hidden", reason: "BROWSER_MARK_IS_NOT_ACCESS", browserMarkIgnored };
  }
  if (input.checkoutStatus !== "ACCESS_GRANTED" || input.reconciliationStatus !== "MATCHED") {
    return { granted: false, playback: "hidden", reason: "GRANT_PREMATURE", browserMarkIgnored };
  }
  if (input.accessStatus !== "GRANTED") {
    return { granted: false, playback: "hidden", reason: "GRANT_PREMATURE", browserMarkIgnored };
  }
  return {
    granted: true,
    playback: "authorized",
    reason: "LOCAL_MACHINE_ACCESS",
    scope: "LOCAL_MACHINE_NOT_BASE_SEPOLIA",
    browserMarkIgnored,
    fundingVerified: false,
    accountingRecognized: false,
  };
}

export function assertBoundPayer(bound: string, presented: string): void {
  if (getAddress(bound) !== getAddress(presented)) throw new Error("PAYER_CHANGED");
}

export function persistedLibraryRow(input: PersistedAccessInput & { releaseId: string; orderId: string }) {
  const access = decidePersistedMasterAccess(input);
  return {
    orderId: input.orderId,
    releaseId: input.releaseId,
    actorRef: input.buyerActorRef,
    playback: access.playback,
    audioUrl: null,
    fundingVerified: false as const,
    accountingRecognized: false as const,
  };
}
