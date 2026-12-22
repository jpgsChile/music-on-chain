import { describe, expect, it } from "vitest";
import { FanEconomyError } from "@/lib/domain/fanEconomy/errors";
import { canonicalizeEvidenceUrl } from "@/lib/fan-economy/canonicalEvidenceUrl";

describe("canonicalizeEvidenceUrl", () => {
  it("keeps meaningful path and query values", () => {
    expect(canonicalizeEvidenceUrl("https://Example.com/watch?v=abc123&list=keep")).toBe(
      "https://example.com/watch?list=keep&v=abc123"
    );
  });

  it("treats tracking params, fragments, default ports, and trailing slashes as equivalent", () => {
    const canonical = canonicalizeEvidenceUrl("https://social.example/posts/42");
    expect(canonicalizeEvidenceUrl("HTTPS://social.example:443/posts/42/?utm_source=ig&fbclid=zz#share")).toBe(
      canonical
    );
  });

  it("rejects non-http URLs and free text", () => {
    expect(() => canonicalizeEvidenceUrl("nota del fan")).toThrow(FanEconomyError);
    expect(() => canonicalizeEvidenceUrl("ftp://example.com/post")).toThrow(FanEconomyError);
    expect(() => canonicalizeEvidenceUrl("javascript:alert(1)")).toThrow(FanEconomyError);
  });
});
