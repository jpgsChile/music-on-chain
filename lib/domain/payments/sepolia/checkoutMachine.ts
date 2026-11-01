/**
 * Checkout states for a future Base Sepolia purchase.
 * LOCAL_MACHINE walks the states in tests. It does not broadcast a transaction.
 * PUBLIC_CHECKOUT can only block.
 */

export const CHECKOUT_STATES = [
  "ORDER_CREATED",
  "AWAITING_APPROVAL",
  "AWAITING_SIGNATURE",
  "READY_TO_SUBMIT",
  "SUBMITTED",
  "EXECUTION_VALIDATED",
  "FINALITY_PENDING",
  "FINALITY_CONFIRMED",
  "RECONCILIATION_MATCHED",
  "ACCESS_GRANTED",
  "FAILED",
  "EXPIRED",
  "BLOCKED",
] as const;

export type CheckoutState = (typeof CHECKOUT_STATES)[number];

export type CheckoutEvent =
  | "APPROVAL_REQUIRED"
  | "SIGNATURE_REQUIRED"
  | "READY"
  | "SUBMIT"
  | "EXECUTION_OK"
  | "EXECUTION_FAIL"
  | "AMBIGUOUS_RECEIPT"
  | "FINALITY_WAIT"
  | "FINALITY_OK"
  | "FINALITY_CONFLICT"
  | "REORG"
  | "RECONCILE_MATCH"
  | "RECONCILE_MISMATCH"
  | "GRANT_ACCESS"
  | "EXPIRE"
  | "BLOCK"
  | "FAIL"
  | "SETTLE_AGAIN"
  | "REPLAY";

export type CheckoutPlanes = {
  authorizationStatus: "NONE" | "PENDING" | "ACCEPTED" | "REJECTED" | "EXPIRED";
  executionStatus: "NONE" | "SUBMITTED" | "VALIDATED" | "INDETERMINATE" | "FAILED";
  finalityStatus: "NONE" | "PENDING" | "CONFIRMED" | "CONFLICT";
  reconciliationStatus: "NONE" | "MATCHED" | "MISMATCH";
  accessStatus: "NONE" | "WITHHELD" | "GRANTED";
};

export type CheckoutTransition = {
  state: CheckoutState;
  planes: CheckoutPlanes;
  broadcast: false;
  fundingVerified: false;
  accountingRecognized: false;
  reason: string;
};

export type CheckoutGuard = {
  mode: "LOCAL_MACHINE" | "PUBLIC_CHECKOUT";
  nowSeconds: bigint;
  expiresAt: bigint;
  requesterActorRef: string;
  buyerActorRef: string;
  sessionActive: boolean;
  snapshotMatches: boolean;
  quorumAgrees: boolean;
  browserMark: boolean;
  fundingVerifiedRequested: boolean;
  accountingRequested: boolean;
  /** Public submission stays impossible in this build. */
  liveSubmissionPermitted: false;
};

const TERMINAL = new Set<CheckoutState>(["FAILED", "EXPIRED", "BLOCKED", "ACCESS_GRANTED"]);

const WITHHELD: CheckoutPlanes = {
  authorizationStatus: "NONE",
  executionStatus: "NONE",
  finalityStatus: "NONE",
  reconciliationStatus: "NONE",
  accessStatus: "WITHHELD",
};

export function transitionCheckout(
  current: CheckoutState,
  event: CheckoutEvent,
  guard: CheckoutGuard,
): CheckoutTransition {
  if (event === "SETTLE_AGAIN") throw new Error("SECOND_SETTLEMENT_FORBIDDEN");
  if (event === "REPLAY") throw new Error("REPLAY");
  if (guard.fundingVerifiedRequested) throw new Error("FUNDING_VERIFIED_FORBIDDEN");
  if (guard.accountingRequested) throw new Error("ACCOUNTING_RECOGNITION_FORBIDDEN");
  if (guard.liveSubmissionPermitted !== false) throw new Error("LIVE_SUBMISSION_FORBIDDEN");
  if (guard.mode === "PUBLIC_CHECKOUT" && event !== "BLOCK") throw new Error("CHECKOUT_BLOCKED");
  if (guard.requesterActorRef !== guard.buyerActorRef) throw new Error("ACTOR_MISMATCH");

  if (event === "EXPIRE") {
    if (guard.nowSeconds <= guard.expiresAt) throw new Error("NOT_EXPIRED");
    if (TERMINAL.has(current) && current !== "ACCESS_GRANTED") throw new Error("ILLEGAL_TRANSITION");
    return result("EXPIRED", { ...WITHHELD, authorizationStatus: "EXPIRED" }, "EXPIRED");
  }

  if (event === "BLOCK") {
    return result("BLOCKED", WITHHELD, "BLOCKED");
  }

  if (event === "REORG") {
    if (
      current !== "FINALITY_PENDING" &&
      current !== "FINALITY_CONFIRMED" &&
      current !== "RECONCILIATION_MATCHED" &&
      current !== "ACCESS_GRANTED"
    ) {
      throw new Error("ILLEGAL_TRANSITION");
    }
    return result(
      "BLOCKED",
      { ...WITHHELD, executionStatus: "VALIDATED", finalityStatus: "CONFLICT" },
      "REORG",
    );
  }

  const next = step(current, event, guard);
  return next;
}

function step(current: CheckoutState, event: CheckoutEvent, guard: CheckoutGuard): CheckoutTransition {
  if (current === "ORDER_CREATED" && event === "APPROVAL_REQUIRED") {
    return result("AWAITING_APPROVAL", WITHHELD, "AWAITING_APPROVAL");
  }
  if (current === "ORDER_CREATED" && event === "FAIL") {
    return result("FAILED", { ...WITHHELD, authorizationStatus: "REJECTED", executionStatus: "FAILED" }, "FAILED");
  }
  if (current === "AWAITING_APPROVAL" && event === "SIGNATURE_REQUIRED") {
    return result("AWAITING_SIGNATURE", { ...WITHHELD, authorizationStatus: "PENDING" }, "AWAITING_SIGNATURE");
  }
  if (current === "AWAITING_APPROVAL" && event === "FAIL") {
    return result("FAILED", { ...WITHHELD, executionStatus: "FAILED" }, "ALLOWANCE_OR_BALANCE");
  }
  if (current === "AWAITING_SIGNATURE" && event === "FAIL") {
    return result("FAILED", { ...WITHHELD, authorizationStatus: "REJECTED" }, "SIGNATURE_REJECTED");
  }
  if (current === "AWAITING_SIGNATURE" && event === "READY") {
    if (!guard.sessionActive) throw new Error("SESSION_REVOKED");
    return result("READY_TO_SUBMIT", { ...WITHHELD, authorizationStatus: "PENDING" }, "READY_TO_SUBMIT");
  }
  if (current === "READY_TO_SUBMIT" && event === "SUBMIT") {
    if (guard.mode !== "LOCAL_MACHINE") throw new Error("CHECKOUT_BLOCKED");
    return result(
      "SUBMITTED",
      { ...WITHHELD, authorizationStatus: "ACCEPTED", executionStatus: "SUBMITTED" },
      "LOCAL_MACHINE_NOT_BROADCAST",
    );
  }
  if (current === "SUBMITTED" && event === "SUBMIT") throw new Error("REPLAY");
  if (current === "SUBMITTED" && event === "EXECUTION_FAIL") {
    return result("FAILED", { ...WITHHELD, executionStatus: "FAILED" }, "EXECUTION_REVERTED");
  }
  if (current === "SUBMITTED" && event === "AMBIGUOUS_RECEIPT") {
    return result(
      "BLOCKED",
      { ...WITHHELD, executionStatus: "INDETERMINATE" },
      "AMBIGUOUS_RECEIPT",
    );
  }
  if (current === "SUBMITTED" && event === "EXECUTION_OK") {
    return result(
      "EXECUTION_VALIDATED",
      { ...WITHHELD, authorizationStatus: "ACCEPTED", executionStatus: "VALIDATED" },
      "EXECUTION_VALIDATED",
    );
  }
  if (current === "EXECUTION_VALIDATED" && event === "FINALITY_WAIT") {
    return result(
      "FINALITY_PENDING",
      {
        ...WITHHELD,
        authorizationStatus: "ACCEPTED",
        executionStatus: "VALIDATED",
        finalityStatus: "PENDING",
      },
      "FINALITY_PENDING",
    );
  }
  if (current === "FINALITY_PENDING" && event === "FINALITY_CONFLICT") {
    return result(
      "BLOCKED",
      {
        ...WITHHELD,
        authorizationStatus: "ACCEPTED",
        executionStatus: "VALIDATED",
        finalityStatus: "CONFLICT",
      },
      "RPC_DISAGREEMENT",
    );
  }
  if (current === "FINALITY_PENDING" && event === "FINALITY_OK") {
    if (!guard.quorumAgrees) throw new Error("QUORUM_REQUIRED");
    return result(
      "FINALITY_CONFIRMED",
      {
        ...WITHHELD,
        authorizationStatus: "ACCEPTED",
        executionStatus: "VALIDATED",
        finalityStatus: "CONFIRMED",
      },
      "FINALITY_CONFIRMED_L2_POLICY",
    );
  }
  if (current === "FINALITY_CONFIRMED" && event === "RECONCILE_MISMATCH") {
    return result(
      "BLOCKED",
      {
        ...WITHHELD,
        authorizationStatus: "ACCEPTED",
        executionStatus: "VALIDATED",
        finalityStatus: "CONFIRMED",
        reconciliationStatus: "MISMATCH",
      },
      "SNAPSHOT_MISMATCH",
    );
  }
  if (current === "FINALITY_CONFIRMED" && event === "RECONCILE_MATCH") {
    if (!guard.snapshotMatches) throw new Error("SNAPSHOT_MISMATCH");
    return result(
      "RECONCILIATION_MATCHED",
      {
        ...WITHHELD,
        authorizationStatus: "ACCEPTED",
        executionStatus: "VALIDATED",
        finalityStatus: "CONFIRMED",
        reconciliationStatus: "MATCHED",
      },
      "RECONCILIATION_MATCHED",
    );
  }
  if (current === "RECONCILIATION_MATCHED" && event === "GRANT_ACCESS") {
    if (!guard.sessionActive) throw new Error("SESSION_REVOKED");
    if (!guard.snapshotMatches) throw new Error("SNAPSHOT_MISMATCH");
    return result(
      "ACCESS_GRANTED",
      {
        authorizationStatus: "ACCEPTED",
        executionStatus: "VALIDATED",
        finalityStatus: "CONFIRMED",
        reconciliationStatus: "MATCHED",
        accessStatus: "GRANTED",
      },
      "LOCAL_MACHINE_ACCESS",
    );
  }
  throw new Error("ILLEGAL_TRANSITION");
}

function result(state: CheckoutState, planes: CheckoutPlanes, reason: string): CheckoutTransition {
  return {
    state,
    planes,
    broadcast: false,
    fundingVerified: false,
    accountingRecognized: false,
    reason,
  };
}

export function initialPlanes(): CheckoutPlanes {
  return { ...WITHHELD };
}
