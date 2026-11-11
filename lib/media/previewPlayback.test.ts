import { describe, expect, it } from "vitest";
import { grantNeedsRenewal } from "./previewPlayback";

describe("grantNeedsRenewal", () => {
  it("renews when expired or within skew", () => {
    const now = Date.parse("2026-11-04T20:00:00.000Z");
    expect(grantNeedsRenewal(new Date(now - 1000).toISOString(), now)).toBe(true);
    expect(grantNeedsRenewal(new Date(now + 2000).toISOString(), now, 5000)).toBe(true);
    expect(grantNeedsRenewal(new Date(now + 30_000).toISOString(), now, 5000)).toBe(false);
  });
});
