import type { Address, Hex } from "viem";
import type { RecipientLine } from "../atomicPurchase/eip712";

/** Verifier identity for this offline cut. Not a funding or settlement claim. */
export const EVIDENCE_VERIFIER_VERSION = "moc-pay-002d1-v1";

/** Base Sepolia chain id required by PAY-002A. */
export const AUTHORIZED_CHAIN_ID = 84532;

export type EvidenceVerdict =
  | "EVIDENCE_VALID"
  | "EVIDENCE_INVALID"
  | "EVIDENCE_INDETERMINATE";

export type FinalityStatus =
  | "VALID_EXECUTION"
  | "FINALITY_PENDING"
  | "FINALITY_CONFIRMED"
  | "FINALITY_CONFLICT";

export type EvidenceReasonCode =
  | "OK"
  | "MALFORMED_INPUT"
  | "WRONG_CHAIN_ID"
  | "RECEIPT_REVERTED"
  | "RECEIPT_TX_MISMATCH"
  | "EVENT_MISSING"
  | "EVENT_DECODE_FAILED"
  | "EVENT_WRONG_CONTRACT"
  | "EVENT_DUPLICATE"
  | "ORDER_MISMATCH"
  | "SNAPSHOT_MISMATCH"
  | "PAYER_MISMATCH"
  | "TOKEN_MISMATCH"
  | "GROSS_MISMATCH"
  | "RECIPIENTS_HASH_MISMATCH"
  | "POLICY_MISMATCH"
  | "FALSE_TOKEN"
  | "FALSE_CONTRACT"
  | "MISSING_PULL"
  | "MISSING_CREDIT"
  | "UNEXPECTED_TRANSFER"
  | "AMBIGUOUS_TRANSFER"
  | "LOG_INDEX_REUSED"
  | "TX_HASH_REUSED"
  | "DUPLICATE_PURCHASE"
  | "INCOMPLETE_EVIDENCE"
  | "WINDOW_EMPTY"
  | "ATTRIBUTION_FAILED";

export type SyntheticLog = {
  address: Address;
  topics: [Hex, ...Hex[]];
  data: Hex;
  logIndex: number;
  transactionHash: Hex;
  blockHash: Hex;
  blockNumber: bigint;
};

export type SyntheticReceipt = {
  status: "success" | "reverted";
  transactionHash: Hex;
  blockHash: Hex;
  blockNumber: bigint;
};

/** Server-side expected purchase. Browser fields are not authority. */
export type ExpectedPurchase = {
  orderId: Hex;
  snapshotHash: Hex;
  payer: Address;
  token: Address;
  grossAmount: bigint;
  recipientsHash: Hex;
  policyVersion: number;
  policyIdHash: Hex;
  recipients: readonly RecipientLine[];
};

export type VerifyAtomicPurchaseEvidenceInput = {
  expected: ExpectedPurchase;
  authorizedContract: Address;
  expectedChainId: number;
  expectedToken: Address;
  receipt: SyntheticReceipt;
  logs: readonly SyntheticLog[];
  /** Observation identity: (chainId, transactionHash, purchaseEventLogIndex). */
  purchaseEventLogIndex: number;
  /**
   * Keys already consumed in this verification session:
   * order keys and (chainId, txHash, logIndex) keys.
   * Pure substitute for a uniqueness table; does not write PostgreSQL.
   */
  usedKeys?: ReadonlySet<string>;
};

export type NormalizedTransferEvidence = {
  logIndex: number;
  from: Address;
  to: Address;
  amount: bigint;
  role: "pull" | "credit";
};

export type NormalizedEvidence = {
  chainId: number;
  transactionHash: Hex;
  blockHash: Hex;
  blockNumber: bigint;
  purchaseContract: Address;
  purchaseLogIndex: number;
  orderId: Hex;
  snapshotHash: Hex;
  payer: Address;
  token: Address;
  grossAmount: bigint;
  recipientsHash: Hex;
  policyVersion: number;
  policyIdHash: Hex;
  transfers: NormalizedTransferEvidence[];
  eventId: string;
};

export type VerifyAtomicPurchaseEvidenceResult = {
  verdict: EvidenceVerdict;
  reasonCode: EvidenceReasonCode;
  orderId: Hex | null;
  eventId: string | null;
  transactionHash: Hex | null;
  blockHash: Hex | null;
  normalizedEvidence: NormalizedEvidence | null;
  verifierVersion: string;
};

export type FinalitySourceView = {
  blockNumber: bigint;
  blockHash: Hex;
};

export type FinalityEvidence = {
  observedBlockNumber: bigint;
  observedBlockHash: Hex;
  /** Synthetic finalized head chain: each entry is number → hash. */
  finalizedChain: readonly FinalitySourceView[];
  sourceA: FinalitySourceView;
  sourceB: FinalitySourceView;
  invalidated?: boolean;
};

export type EvaluateFinalityResult = {
  status: FinalityStatus;
  reasonCode: string;
  observedBlockHash: Hex;
  observedBlockNumber: bigint;
  verifierVersion: string;
};
