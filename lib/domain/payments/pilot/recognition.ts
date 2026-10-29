/**
 * Separate planes. None of them implies the next one.
 * Accounting recognition stays closed unless a later authorized gate passes
 * ACCOUNTING_GATE "AUTHORIZED". This module does not write a ledger.
 */

export type ExecutionPlane = "NONE" | "EXECUTION_VALIDATED" | "EXECUTION_REJECTED" | "EXECUTION_INDETERMINATE";
export type FinalityPlane = "NONE" | "FINALITY_PENDING" | "FINALITY_CONFIRMED" | "FINALITY_CONFLICT";
export type EconomicsPlane = "NONE" | "ECONOMIC_MATCHED" | "ECONOMIC_MISMATCH";
export type AccountingGate = "CLOSED" | "AUTHORIZED";
export type AccountingPlane = "NONE" | "ACCOUNTING_ELIGIBLE" | "ACCOUNTING_RECOGNIZED" | "ACCOUNTING_BLOCKED";
export type ContentPlane = "NONE" | "CONTENT_ACCESS_WITHHELD" | "CONTENT_ACCESS_GRANTED" | "CONTENT_ACCESS_REVOKED";

export type PilotRecognition = {
  execution: ExecutionPlane;
  finality: FinalityPlane;
  economics: EconomicsPlane;
  accounting: AccountingPlane;
  content: ContentPlane;
  accountingGate: AccountingGate;
  executableSettlement: false;
  fundingVerified: false;
  secondSettlement: false;
};

export function evaluatePilotRecognition(input: {
  execution: ExecutionPlane;
  finality: FinalityPlane;
  economics: EconomicsPlane;
  accountingGate?: AccountingGate;
  contentRevoked?: boolean;
}): PilotRecognition {
  const gate = input.accountingGate ?? "CLOSED";
  const baseOk =
    input.execution === "EXECUTION_VALIDATED" &&
    input.finality === "FINALITY_CONFIRMED" &&
    input.economics === "ECONOMIC_MATCHED";

  let accounting: AccountingPlane = "NONE";
  if (
    input.execution === "EXECUTION_REJECTED" ||
    input.execution === "EXECUTION_INDETERMINATE" ||
    input.finality === "FINALITY_CONFLICT" ||
    input.economics === "ECONOMIC_MISMATCH"
  ) {
    accounting = "ACCOUNTING_BLOCKED";
  } else if (baseOk) {
    accounting = gate === "AUTHORIZED" ? "ACCOUNTING_RECOGNIZED" : "ACCOUNTING_ELIGIBLE";
  }

  let content: ContentPlane = "CONTENT_ACCESS_WITHHELD";
  if (input.contentRevoked) content = "CONTENT_ACCESS_REVOKED";
  else if (baseOk) content = "CONTENT_ACCESS_GRANTED";
  else if (input.execution === "NONE" && input.finality === "NONE") content = "NONE";

  return {
    execution: input.execution,
    finality: input.finality,
    economics: input.economics,
    accounting,
    content,
    accountingGate: gate,
    executableSettlement: false,
    fundingVerified: false,
    secondSettlement: false,
  };
}

/** A database failure during reconciliation must not grant access or pay again. */
export function holdOnPostgresFailure(): PilotRecognition {
  return evaluatePilotRecognition({
    execution: "EXECUTION_INDETERMINATE",
    finality: "NONE",
    economics: "NONE",
    accountingGate: "CLOSED",
  });
}
