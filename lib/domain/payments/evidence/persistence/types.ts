import type { Address, Hex } from "viem";
import type { NormalizedEvidence } from "../types";

/** Execution / observation status. Separate from finality and from accounting. */
export type PersistedEvidenceStatus =
  | "OBSERVED"
  | "EXECUTION_VALID"
  | "INVALID"
  | "INDETERMINATE"
  | "CONFLICTED"
  | "REORG_DETECTED";

/** Finality status stored beside execution. Never implies funding=verified. */
export type PersistedFinalityStatus =
  | "NONE"
  | "VALID_EXECUTION"
  | "FINALITY_PENDING"
  | "FINALITY_CONFIRMED"
  | "FINALITY_CONFLICT";

export type PersistObservationInput = {
  purchaseOrderRef: string;
  chainId: number;
  contractAddress: Address;
  transactionHash: Hex;
  logIndex: number;
  blockNumber: bigint;
  blockHash: Hex;
  orderId: Hex;
  snapshotHash: Hex;
  payer: Address;
  token: Address;
  grossAmount: bigint;
  recipientsHash: Hex;
  policyVersion: number;
  policyIdHash: Hex;
  verificationVersion: string;
  evidenceStatus: PersistedEvidenceStatus;
  finalityStatus: PersistedFinalityStatus;
  failureReason?: string | null;
  normalized?: NormalizedEvidence | null;
  /** When true, claim the order binding if execution is valid. */
  claimOrder?: boolean;
};

export type PersistObservationResult =
  | {
      outcome: "CREATED" | "IDEMPOTENT_REPLAY";
      evidenceId: string;
      evidenceStatus: PersistedEvidenceStatus;
      finalityStatus: PersistedFinalityStatus;
      attemptId: string;
    }
  | {
      outcome: "CONFLICT" | "ORDER_CLAIMED" | "REJECTED";
      evidenceId: string | null;
      evidenceStatus: PersistedEvidenceStatus;
      finalityStatus: PersistedFinalityStatus;
      attemptId: string;
      reasonCode: string;
    };

export type UpdateFinalityInput = {
  evidenceId: string;
  finalityStatus: PersistedFinalityStatus;
  blockHash: Hex;
  verificationVersion: string;
  reasonCode: string;
};
