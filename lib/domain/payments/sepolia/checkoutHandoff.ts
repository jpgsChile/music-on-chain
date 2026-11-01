import { getAddress, type Address, type Hex } from "viem";
import {
  hashPurchaseDigest,
  type PurchaseAuthorization,
} from "@/lib/domain/payments/atomicPurchase/eip712";
import { evaluateSepoliaActivation } from "./activationGate";
import { assertTestnetPolicyClosed } from "./financialPolicy";
import { masterAccessFromBrowserMark } from "@/lib/domain/payments/pilot/library";

export type BlockedHandoff = {
  signed: false;
  signature: null;
  broadcast: false;
  digest: Hex | null;
  allowance: "NOT_REQUESTED";
  fundingVerified: false;
  accountingRecognized: false;
  access: "WITHHELD";
  secondSettlement: false;
  liveSubmissionPermitted: false;
  browserMarkGrantsAccess: false;
  reason: "CONTRACT_ADDRESS_MISSING" | "UNSIGNED_DRAFT";
};

/** Prepares an unsigned EIP-712 digest. It does not sign, approve, or broadcast. */
export function prepareBlockedCheckoutHandoff(input: {
  authorization: PurchaseAuthorization;
  verifyingContract: string | null;
}): BlockedHandoff {
  const activation = evaluateSepoliaActivation({});
  if (activation.liveSubmissionPermitted !== false) throw new Error("LIVE_SUBMISSION_FORBIDDEN");
  assertTestnetPolicyClosed();
  if (masterAccessFromBrowserMark() !== false) throw new Error("BROWSER_MARK_BYPASS");
  const base = {
    signed: false as const,
    signature: null,
    broadcast: false as const,
    allowance: "NOT_REQUESTED" as const,
    fundingVerified: false as const,
    accountingRecognized: false as const,
    access: "WITHHELD" as const,
    secondSettlement: false as const,
    liveSubmissionPermitted: false as const,
    browserMarkGrantsAccess: false as const,
  };
  if (!input.verifyingContract) {
    return { ...base, digest: null, reason: "CONTRACT_ADDRESS_MISSING" };
  }
  const verifyingContract = getAddress(input.verifyingContract) as Address;
  return {
    ...base,
    digest: hashPurchaseDigest({ chainId: 84532, verifyingContract }, input.authorization),
    reason: "UNSIGNED_DRAFT",
  };
}
