import { getAddress, type Address, type Hex } from "viem";
import type { RecipientLine } from "../atomicPurchase/eip712";
import type {
  ExpectedPurchase,
  FinalityEvidence,
  NormalizedEvidence,
  VerifyAtomicPurchaseEvidenceResult,
} from "./types";

/**
 * Read-only domain shapes for the offline verifier.
 * These adapters do not mutate aggregates, write EconomicRevenue,
 * open SettlementIntent, or call allocateByBps.
 */

export type PurchaseOrderView = {
  orderId: Hex;
  payer: Address;
  token: Address;
  grossAmount: bigint;
  expiresAt: bigint;
  policyVersion: number;
  policyIdHash: Hex;
  recipients: readonly RecipientLine[];
  status: "OPEN" | "PAID" | "EXPIRED" | "CANCELLED";
};

export type EconomicSnapshotView = {
  snapshotHash: Hex;
  policyVersion: number;
  policyIdHash: Hex;
  grossAmount: bigint;
  recipientsHash: Hex;
};

export type PaymentEvidenceView = {
  chainId: number;
  transactionHash: Hex;
  logIndex: number;
  blockHash: Hex;
  blockNumber: bigint;
  orderId: Hex;
  state:
    | "EVIDENCE_CANDIDATE"
    | "EVIDENCE_OBSERVED"
    | "EVIDENCE_FINALITY_PENDING"
    | "EVIDENCE_VERIFIED"
    | "EVIDENCE_REJECTED"
    | "EVIDENCE_INVALIDATED";
};

export type AtomicPurchaseExecutedView = {
  orderId: Hex;
  snapshotHash: Hex;
  payer: Address;
  token: Address;
  grossAmount: bigint;
  recipientsHash: Hex;
  policyVersion: number;
  policyIdHash: Hex;
};

export type Erc20TransferView = {
  token: Address;
  from: Address;
  to: Address;
  amount: bigint;
  logIndex: number;
};

/** Build the expected purchase from order + immutable snapshot. Browser fields are ignored. */
export function expectedPurchaseFromDomain(input: {
  order: PurchaseOrderView;
  snapshot: EconomicSnapshotView;
}): ExpectedPurchase | { error: "SNAPSHOT_ORDER_MISMATCH" } {
  const { order, snapshot } = input;
  if (order.grossAmount !== snapshot.grossAmount) return { error: "SNAPSHOT_ORDER_MISMATCH" };
  if (order.policyVersion !== snapshot.policyVersion) return { error: "SNAPSHOT_ORDER_MISMATCH" };
  if (order.policyIdHash.toLowerCase() !== snapshot.policyIdHash.toLowerCase()) {
    return { error: "SNAPSHOT_ORDER_MISMATCH" };
  }
  return {
    orderId: order.orderId,
    snapshotHash: snapshot.snapshotHash,
    payer: getAddress(order.payer),
    token: getAddress(order.token),
    grossAmount: order.grossAmount,
    recipientsHash: snapshot.recipientsHash,
    policyVersion: order.policyVersion,
    policyIdHash: order.policyIdHash,
    recipients: order.recipients,
  };
}

/** Map a valid verifier result to a read-only PaymentEvidence observation. Never sets funding. */
export function paymentEvidenceFromVerification(
  result: VerifyAtomicPurchaseEvidenceResult,
): PaymentEvidenceView | null {
  if (result.verdict !== "EVIDENCE_VALID" || !result.normalizedEvidence) return null;
  const evidence = result.normalizedEvidence;
  return {
    chainId: evidence.chainId,
    transactionHash: evidence.transactionHash,
    logIndex: evidence.purchaseLogIndex,
    blockHash: evidence.blockHash,
    blockNumber: evidence.blockNumber,
    orderId: evidence.orderId,
    state: "EVIDENCE_OBSERVED",
  };
}

export function atomicPurchaseViewFromEvidence(
  evidence: NormalizedEvidence,
): AtomicPurchaseExecutedView {
  return {
    orderId: evidence.orderId,
    snapshotHash: evidence.snapshotHash,
    payer: evidence.payer,
    token: evidence.token,
    grossAmount: evidence.grossAmount,
    recipientsHash: evidence.recipientsHash,
    policyVersion: evidence.policyVersion,
    policyIdHash: evidence.policyIdHash,
  };
}

export function transferViewsFromEvidence(evidence: NormalizedEvidence): Erc20TransferView[] {
  return evidence.transfers.map((row) => ({
    token: evidence.token,
    from: row.from,
    to: row.to,
    amount: row.amount,
    logIndex: row.logIndex,
  }));
}

/** Finality stays a separate input. This adapter only types the boundary. */
export function asFinalityEvidence(input: FinalityEvidence): FinalityEvidence {
  return {
    observedBlockNumber: input.observedBlockNumber,
    observedBlockHash: input.observedBlockHash,
    finalizedChain: input.finalizedChain,
    sourceA: input.sourceA,
    sourceB: input.sourceB,
    invalidated: input.invalidated,
  };
}
