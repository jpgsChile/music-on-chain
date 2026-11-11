import { describe, expect, it } from "vitest";
import {
  assertApprovedDevDatabaseUrl,
  guardStudioSyntheticHarness,
  hasForbiddenIdentityOverrides,
  isAuthorizedSyntheticHarnessActor,
} from "./studioSyntheticHarnessGuard";

const DEV_DB =
  "postgresql://moc_pilot:secret@127.0.0.1:5434/moc_pilot_identity?schema=public";

function base(over: Partial<Parameters<typeof guardStudioSyntheticHarness>[0]> = {}) {
  return guardStudioSyntheticHarness({
    enabled: "1",
    nodeEnv: "development",
    host: "127.0.0.1:3000",
    forwardedHost: null,
    databaseUrl: DEV_DB,
    loopbackListener: "1",
    runId: "g5b4a1-testrun01",
    ...over,
  });
}

describe("guardStudioSyntheticHarness activation", () => {
  it("allows only when all fail-closed checks pass", () => {
    const r = base();
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.runId).toBe("g5b4a1-testrun01");
  });

  it("denies when flag absent or 0", () => {
    expect(base({ enabled: undefined }).ok).toBe(false);
    expect(base({ enabled: "0" }).ok).toBe(false);
    const a = base({ enabled: undefined });
    if (!a.ok) expect(a.reason).toBe("HARNESS_DISABLED");
  });

  it("denies production even with flag=1", () => {
    const r = base({ nodeEnv: "production" });
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.status).toBe(403);
      expect(r.reason).toBe("PRODUCTION_FORBIDDEN");
    }
  });

  it("denies nonlocal host", () => {
    const r = base({ host: "evil.example" });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("HOST_NOT_LOCAL");
  });

  it("denies non-local forwarded host", () => {
    const forged = base({ forwardedHost: "evil.example" });
    expect(forged.ok).toBe(false);
    if (!forged.ok) expect(forged.reason).toBe("FORWARDED_HOST_REJECTED");
  });

  it("allows local forwarded host (Next.js loopback injection)", () => {
    expect(
      base({ host: "127.0.0.1:3000", forwardedHost: "127.0.0.1:3000" }).ok
    ).toBe(true);
    expect(
      base({ host: "127.0.0.1:3000", forwardedHost: "localhost:3000" }).ok
    ).toBe(true);
  });

  it("denies unconfirmed loopback listener", () => {
    const r = base({ loopbackListener: undefined });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("LOOPBACK_LISTENER_UNCONFIRMED");
  });

  it("denies unapproved database targets", () => {
    expect(base({ databaseUrl: undefined }).ok).toBe(false);
    expect(
      base({
        databaseUrl: "postgresql://u:p@db.example.com:5434/moc_pilot_identity",
      }).ok
    ).toBe(false);
    expect(
      base({
        databaseUrl: "postgresql://u:p@127.0.0.1:5432/moc_pilot_identity",
      }).ok
    ).toBe(false);
    expect(
      base({
        databaseUrl: "postgresql://u:p@127.0.0.1:5434/postgres",
      }).ok
    ).toBe(false);
  });

  it("denies missing/short run id", () => {
    expect(base({ runId: undefined }).ok).toBe(false);
    expect(base({ runId: "short" }).ok).toBe(false);
  });
});

describe("assertApprovedDevDatabaseUrl", () => {
  it("accepts approved DEV URL", () => {
    expect(assertApprovedDevDatabaseUrl(DEV_DB).ok).toBe(true);
  });
});

describe("isAuthorizedSyntheticHarnessActor", () => {
  const runId = "g5b4a1-testrun01";
  it("allows g5 actor containing run id", () => {
    expect(
      isAuthorizedSyntheticHarnessActor(`moc:actor:g5b4a1-a-${runId}`, runId)
    ).toBe(true);
  });
  it("denies non-synthetic, other run, or cleaver", () => {
    expect(isAuthorizedSyntheticHarnessActor("moc:actor:prod-user", runId)).toBe(
      false
    );
    expect(
      isAuthorizedSyntheticHarnessActor("moc:actor:g5b4a1-a-other-run", runId)
    ).toBe(false);
    expect(
      isAuthorizedSyntheticHarnessActor(`moc:actor:g5-cleaver-${runId}`, runId)
    ).toBe(false);
  });
});

describe("hasForbiddenIdentityOverrides", () => {
  it("rejects query/header actor overrides", () => {
    expect(
      hasForbiddenIdentityOverrides({
        url: "http://127.0.0.1/api/pilot/studio-harness/whoami?actorRef=x",
        headerActorRef: null,
      })
    ).toBe(true);
    expect(
      hasForbiddenIdentityOverrides({
        url: "http://127.0.0.1/api/pilot/studio-harness/whoami",
        headerActorRef: "moc:actor:forged",
      })
    ).toBe(true);
    expect(
      hasForbiddenIdentityOverrides({
        url: "http://127.0.0.1/api/pilot/studio-harness/whoami",
        headerActorRef: null,
      })
    ).toBe(false);
  });
});
