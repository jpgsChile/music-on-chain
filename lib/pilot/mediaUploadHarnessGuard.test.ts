import { describe, expect, it } from "vitest";
import { guardMediaUploadHarness } from "./mediaUploadHarnessGuard";

describe("guardMediaUploadHarness", () => {
  it("forbids production", () => {
    const r = guardMediaUploadHarness({
      enabled: "1",
      nodeEnv: "production",
      host: "localhost:3000",
    });
    expect(r.ok).toBe(false);
  });

  it("requires flag and local host", () => {
    expect(
      guardMediaUploadHarness({
        enabled: undefined,
        nodeEnv: "development",
        host: "localhost:3000",
      }).ok,
    ).toBe(false);
    expect(
      guardMediaUploadHarness({
        enabled: "1",
        nodeEnv: "development",
        host: "evil.example",
      }).ok,
    ).toBe(false);
    expect(
      guardMediaUploadHarness({
        enabled: "1",
        nodeEnv: "development",
        host: "localhost:3000",
      }).ok,
    ).toBe(true);
  });
});
