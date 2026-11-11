import { describe, expect, it } from "vitest";
import { guardMediaPlaybackHarness } from "./mediaPlaybackHarnessGuard";

describe("guardMediaPlaybackHarness", () => {
  it("forbids production and non-local hosts", () => {
    expect(
      guardMediaPlaybackHarness({
        enabled: "1",
        nodeEnv: "production",
        host: "localhost:3000",
      }).ok,
    ).toBe(false);
    expect(
      guardMediaPlaybackHarness({
        enabled: "1",
        nodeEnv: "development",
        host: "evil.example",
      }).ok,
    ).toBe(false);
    expect(
      guardMediaPlaybackHarness({
        enabled: "1",
        nodeEnv: "development",
        host: "localhost:3000",
      }).ok,
    ).toBe(true);
  });
});
