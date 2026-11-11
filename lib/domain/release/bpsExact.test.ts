import { describe, expect, it } from "vitest";
import { exactPercentToBps } from "./bpsExact";

describe("exactPercentToBps — D-G4-04", () => {
  it("maps exact percentages to integer bps", () => {
    expect(exactPercentToBps(0)).toBe(0);
    expect(exactPercentToBps(100)).toBe(10_000);
    expect(exactPercentToBps(50)).toBe(5_000);
    expect(exactPercentToBps(12.34)).toBe(1_234);
    expect(exactPercentToBps(33.33)).toBe(3_333);
  });

  it("rejects non-exact or out-of-range floats (no silent rounding)", () => {
    expect(exactPercentToBps(33.333)).toBeNull();
    expect(exactPercentToBps(12.345)).toBeNull();
    expect(exactPercentToBps(-1)).toBeNull();
    expect(exactPercentToBps(100.01)).toBeNull();
    expect(exactPercentToBps(Number.NaN)).toBeNull();
    expect(exactPercentToBps(Number.POSITIVE_INFINITY)).toBeNull();
  });
});
