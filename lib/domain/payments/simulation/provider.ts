import {
  SIMULATED_PAYMENT_ACCEPTED,
  SIMULATED_PAYMENT_OBSERVED,
  SIMULATED_PAYMENT_REJECTED,
} from "@/lib/domain/payments/simulation/constants";

export type SimulatedTenderAction = "observe" | "accept" | "reject";

/**
 * Pure comparison. No RPC, no wallet, no receipt, no funding status.
 * A matching tender is SIMULATED_PAYMENT_ACCEPTED, never verified.
 */
export function evaluateSimulatedTender(
  expectedUnits: bigint,
  action: SimulatedTenderAction,
  tenderUnits: bigint
): { state: string; reason: string } {
  if (expectedUnits <= 0n) throw new Error("PRICE_REQUIRED");
  if (action === "reject") {
    return { state: SIMULATED_PAYMENT_REJECTED, reason: "REJECTED" };
  }
  if (action === "observe") {
    return { state: SIMULATED_PAYMENT_OBSERVED, reason: "OBSERVED" };
  }
  if (tenderUnits === expectedUnits) {
    return { state: SIMULATED_PAYMENT_ACCEPTED, reason: "ACCEPTED" };
  }
  if (tenderUnits < expectedUnits) {
    return { state: SIMULATED_PAYMENT_REJECTED, reason: "UNDERPAID" };
  }
  return { state: SIMULATED_PAYMENT_REJECTED, reason: "OVERPAID" };
}
