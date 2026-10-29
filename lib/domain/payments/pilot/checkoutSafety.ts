/**
 * Public checkout classification.
 * A native transfer, a direct ERC-20 transfer, a browser success flag,
 * or a labeled simulation is not a verified USDC atomic purchase.
 */

export type TenderClass =
  | "NATIVE_TRANSFER_NOT_USDC"
  | "DIRECT_ERC20_NOT_ATOMIC"
  | "CLIENT_ASSERTION_NOT_PAYMENT"
  | "SIMULATION_NOT_PAYMENT"
  | "ATOMIC_PURCHASE_CANDIDATE";

export type TenderClassification = {
  kind: TenderClass;
  usdcPurchase: false;
  fundingVerified: false;
  contentAccessGranted: false;
  confirmedPayment: false;
};

const CLOSED: Omit<TenderClassification, "kind"> = {
  usdcPurchase: false,
  fundingVerified: false,
  contentAccessGranted: false,
  confirmedPayment: false,
};

export function classifyTender(input: {
  asset: "native" | "erc20" | "usdc-atomic" | "simulation";
  viaAtomicPurchase: boolean;
  clientClaimsSuccess?: boolean;
  presentedAsRealUsdc?: boolean;
}): TenderClassification {
  if (input.asset === "native") {
    return { kind: "NATIVE_TRANSFER_NOT_USDC", ...CLOSED };
  }
  if (input.asset === "simulation") {
    return { kind: "SIMULATION_NOT_PAYMENT", ...CLOSED };
  }
  if (input.clientClaimsSuccess && !input.viaAtomicPurchase) {
    return { kind: "CLIENT_ASSERTION_NOT_PAYMENT", ...CLOSED };
  }
  if (input.asset === "erc20" && !input.viaAtomicPurchase) {
    return { kind: "DIRECT_ERC20_NOT_ATOMIC", ...CLOSED };
  }
  if (input.asset === "usdc-atomic" && input.viaAtomicPurchase && input.presentedAsRealUsdc !== true) {
    return { kind: "ATOMIC_PURCHASE_CANDIDATE", ...CLOSED };
  }
  return { kind: "CLIENT_ASSERTION_NOT_PAYMENT", ...CLOSED };
}

/** A candidate still needs server evidence. This never promotes funding. */
export function candidateIsNotConfirmed(kind: TenderClass): boolean {
  return kind === "ATOMIC_PURCHASE_CANDIDATE";
}

export function assessCheckoutSession(input: {
  connected: boolean;
  chainId: number | null;
  expectedChainId: number;
}): { proceed: false; reason: "WALLET_DISCONNECTED" | "CHAIN_CHANGED" } | { proceed: true; reason: "SESSION_OK" } {
  if (!input.connected) return { proceed: false, reason: "WALLET_DISCONNECTED" };
  if (input.chainId !== input.expectedChainId) return { proceed: false, reason: "CHAIN_CHANGED" };
  return { proceed: true, reason: "SESSION_OK" };
}
