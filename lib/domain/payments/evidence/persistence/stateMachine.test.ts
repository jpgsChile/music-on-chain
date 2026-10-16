import { describe, expect, it } from "vitest";
import {
  accountingAllowedFor,
  canTransitionAccounting,
  canTransitionExecution,
  canTransitionFinality,
  defaultAccountingFor,
  invalidObservationBlocksOrderBinding,
} from "./stateMachine";

describe("evidence state machine", () => {
  it("separates execution, finality, and accounting planes", () => {
    expect(canTransitionExecution("OBSERVED", "EXECUTION_VALID")).toBe(true);
    expect(canTransitionExecution("INVALID", "EXECUTION_VALID")).toBe(false);
    expect(canTransitionFinality("FINALITY_CONFIRMED", "FINALITY_CONFLICT")).toBe(true);
    expect(canTransitionFinality("FINALITY_CONFLICT", "FINALITY_CONFIRMED")).toBe(false);
    expect(canTransitionAccounting("NONE", "PREVIEW_ONLY")).toBe(true);
    expect(canTransitionAccounting("PREVIEW_ONLY", "NONE")).toBe(false);
  });

  it("never allows implicit accounting recognition", () => {
    expect(
      accountingAllowedFor({
        execution: "EXECUTION_VALID",
        finality: "FINALITY_CONFIRMED",
        accounting: "NONE",
      }),
    ).toBe(false);
    expect(defaultAccountingFor("EXECUTION_VALID")).toBe("PREVIEW_ONLY");
    expect(defaultAccountingFor("INVALID")).toBe("BLOCKED");
    expect(invalidObservationBlocksOrderBinding()).toBe(false);
  });
});
