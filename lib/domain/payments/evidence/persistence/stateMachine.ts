import type { PersistedEvidenceStatus, PersistedFinalityStatus } from "./types";

/** Accounting recognition is independent and never auto-promoted from execution/finality. */
export type AccountingRecognitionStatus = "NONE" | "PREVIEW_ONLY" | "BLOCKED";

export type EvidencePlane = {
  execution: PersistedEvidenceStatus;
  finality: PersistedFinalityStatus;
  accounting: AccountingRecognitionStatus;
};

const EXECUTION_TRANSITIONS: Record<PersistedEvidenceStatus, readonly PersistedEvidenceStatus[]> = {
  OBSERVED: ["EXECUTION_VALID", "INVALID", "INDETERMINATE", "CONFLICTED"],
  EXECUTION_VALID: ["CONFLICTED", "REORG_DETECTED"],
  INVALID: ["CONFLICTED"],
  INDETERMINATE: ["EXECUTION_VALID", "INVALID", "CONFLICTED"],
  CONFLICTED: [],
  REORG_DETECTED: ["CONFLICTED"],
};

const FINALITY_TRANSITIONS: Record<PersistedFinalityStatus, readonly PersistedFinalityStatus[]> = {
  NONE: ["VALID_EXECUTION", "FINALITY_PENDING", "FINALITY_CONFLICT"],
  VALID_EXECUTION: ["FINALITY_PENDING", "FINALITY_CONFIRMED", "FINALITY_CONFLICT"],
  FINALITY_PENDING: ["FINALITY_CONFIRMED", "FINALITY_CONFLICT", "FINALITY_PENDING"],
  FINALITY_CONFIRMED: ["FINALITY_CONFLICT"],
  FINALITY_CONFLICT: [],
};

const ACCOUNTING_TRANSITIONS: Record<
  AccountingRecognitionStatus,
  readonly AccountingRecognitionStatus[]
> = {
  NONE: ["PREVIEW_ONLY", "BLOCKED"],
  PREVIEW_ONLY: ["BLOCKED"],
  BLOCKED: [],
};

export function canTransitionExecution(
  from: PersistedEvidenceStatus,
  to: PersistedEvidenceStatus,
): boolean {
  return EXECUTION_TRANSITIONS[from].includes(to);
}

export function canTransitionFinality(
  from: PersistedFinalityStatus,
  to: PersistedFinalityStatus,
): boolean {
  return FINALITY_TRANSITIONS[from].includes(to);
}

export function canTransitionAccounting(
  from: AccountingRecognitionStatus,
  to: AccountingRecognitionStatus,
): boolean {
  return ACCOUNTING_TRANSITIONS[from].includes(to);
}

/**
 * Implicit recognition is forbidden. INVALID / CONFLICTED / REORG_DETECTED
 * can never become an economic recognition by side effect.
 */
export function accountingAllowedFor(plane: EvidencePlane): boolean {
  if (
    plane.execution === "INVALID" ||
    plane.execution === "CONFLICTED" ||
    plane.execution === "REORG_DETECTED" ||
    plane.execution === "INDETERMINATE"
  ) {
    return false;
  }
  if (plane.finality === "FINALITY_CONFLICT") return false;
  // This cut never authorizes recognition — only previews.
  return false;
}

export function defaultAccountingFor(execution: PersistedEvidenceStatus): AccountingRecognitionStatus {
  if (
    execution === "INVALID" ||
    execution === "CONFLICTED" ||
    execution === "REORG_DETECTED" ||
    execution === "INDETERMINATE"
  ) {
    return "BLOCKED";
  }
  if (execution === "EXECUTION_VALID") return "PREVIEW_ONLY";
  return "NONE";
}

/**
 * An INVALID observation does not claim the order binding.
 * A later EXECUTION_VALID on a different (txHash, logIndex) may still bind.
 */
export function invalidObservationBlocksOrderBinding(): false {
  return false;
}
