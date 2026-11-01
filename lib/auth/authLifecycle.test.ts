import { afterEach, describe, expect, it } from "vitest";
import {
  canInvokePrivyLogin,
  clearPrivyOriginDecisionCache,
  connectRecoveryAction,
  disconnectedSessionState,
  getAuthLoggingOut,
  readPrivyOriginDecisionCache,
  resolveAuthConnectGate,
  resolveStudioGatePhase,
  setAuthLoggingOut,
  shouldRetrySessionPost,
  studioRecoveryAction,
  mocLogoutRevocationConfirmed,
  summarizeLogoutResults,
  writePrivyOriginDecisionCache,
} from "./authLifecycle";

afterEach(() => {
  clearPrivyOriginDecisionCache();
  setAuthLoggingOut(false);
});

describe("resolveAuthConnectGate — login / logout / reconnect", () => {
  it("allows connect when ready and origin allowed (initial login)", () => {
    const gate = resolveAuthConnectGate({
      loggingOut: false,
      ready: true,
      readyTimedOut: false,
      origin: "allowed",
    });
    expect(gate).toBe("can_connect");
    expect(canInvokePrivyLogin(gate)).toBe(true);
  });

  it("blocks connect while logging out so the selector does not race Privy", () => {
    const gate = resolveAuthConnectGate({
      loggingOut: true,
      ready: true,
      readyTimedOut: false,
      origin: "allowed",
    });
    expect(gate).toBe("logging_out");
    expect(canInvokePrivyLogin(gate)).toBe(false);
  });

  it("reopens the selector after logout without a document reload", () => {
    const duringLogout = resolveAuthConnectGate({
      loggingOut: true,
      ready: true,
      readyTimedOut: false,
      origin: "allowed",
    });
    const afterLogout = resolveAuthConnectGate({
      loggingOut: false,
      ready: true,
      readyTimedOut: false,
      origin: "allowed",
    });
    expect(duringLogout).toBe("logging_out");
    expect(afterLogout).toBe("can_connect");
    expect(connectRecoveryAction(afterLogout)).toBeNull();
  });

  it("uses soft ready-wait reset instead of a permanent loading lock", () => {
    const gate = resolveAuthConnectGate({
      loggingOut: false,
      ready: false,
      readyTimedOut: true,
      origin: "allowed",
    });
    expect(gate).toBe("ready_timed_out");
    expect(connectRecoveryAction(gate)).toBe("reset_ready_wait");
    expect(canInvokePrivyLogin(gate)).toBe(false);
  });

  it("retries origin when unknown or blocked", () => {
    expect(
      connectRecoveryAction(
        resolveAuthConnectGate({
          loggingOut: false,
          ready: true,
          readyTimedOut: false,
          origin: "unknown",
        }),
      ),
    ).toBe("retry_origin");
    expect(
      connectRecoveryAction(
        resolveAuthConnectGate({
          loggingOut: false,
          ready: true,
          readyTimedOut: false,
          origin: "blocked",
        }),
      ),
    ).toBe("retry_origin");
  });
});

describe("resolveStudioGatePhase", () => {
  it("returns disconnected after successful logout", () => {
    expect(
      resolveStudioGatePhase({
        loggingOut: false,
        ready: true,
        authenticated: false,
        sessionLoading: false,
        sessionError: null,
        hasBinding: false,
        waitTimedOut: false,
      }),
    ).toBe("disconnected");
  });

  it("returns authenticated when binding is present (same ActorRef path)", () => {
    expect(
      resolveStudioGatePhase({
        loggingOut: false,
        ready: true,
        authenticated: true,
        sessionLoading: false,
        sessionError: null,
        hasBinding: true,
        waitTimedOut: false,
      }),
    ).toBe("authenticated");
  });

  it("recovers session_error and wait_timed_out via logout_and_reset (no F5)", () => {
    expect(studioRecoveryAction("session_error")).toBe("logout_and_reset");
    expect(studioRecoveryAction("wait_timed_out")).toBe("logout_and_reset");
    expect(studioRecoveryAction("disconnected")).toBeNull();
  });
});

describe("shouldRetrySessionPost", () => {
  it("retries once when the access token is not ready after re-login", () => {
    expect(
      shouldRetrySessionPost(
        {
          ok: false,
          status: 401,
          error: "UNAUTHENTICATED",
          hasBinding: false,
          hasAccessToken: false,
        },
        false,
      ),
    ).toBe(true);
  });

  it("retries INVALID_TOKEN / JWKS once and stops after retry", () => {
    const invalid = {
      ok: false,
      status: 401,
      error: "INVALID_TOKEN",
      hasBinding: false,
      hasAccessToken: true,
    };
    expect(shouldRetrySessionPost(invalid, false)).toBe(true);
    expect(shouldRetrySessionPost(invalid, true)).toBe(false);
  });

  it("does not retry a successful post", () => {
    expect(
      shouldRetrySessionPost(
        {
          ok: true,
          status: 200,
          error: null,
          hasBinding: true,
          hasAccessToken: true,
        },
        false,
      ),
    ).toBe(false);
  });
});

describe("logout results and disconnected session", () => {
  it("confirms MOC revocation only when the server reports mocSessionsRevoked", () => {
    expect(mocLogoutRevocationConfirmed(200, { ok: true, mocSessionsRevoked: true })).toBe(true);
    expect(mocLogoutRevocationConfirmed(200, { ok: true, mocSessionsRevoked: false })).toBe(false);
    expect(mocLogoutRevocationConfirmed(503, { ok: false, mocSessionsRevoked: false })).toBe(false);
  });

  it("allows UI reconnect after server logout error", () => {
    const summary = summarizeLogoutResults(false, true);
    expect(summary.moc).toBe("server_error");
    expect(summary.privy).toBe("ok");
    expect(summary.uiMayReconnect).toBe(true);
  });

  it("allows UI reconnect after Privy logout error", () => {
    const summary = summarizeLogoutResults(true, false);
    expect(summary.moc).toBe("ok");
    expect(summary.privy).toBe("privy_error");
    expect(summary.uiMayReconnect).toBe(true);
  });

  it("clears loading and error on disconnected session state", () => {
    expect(disconnectedSessionState()).toEqual({
      loading: false,
      binding: null,
      error: null,
    });
  });
});

describe("origin decision cache (reconnect without F5)", () => {
  it("returns a cached allow decision for the same href within TTL", () => {
    const href = "http://127.0.0.1:3461/";
    writePrivyOriginDecisionCache(href, "allowed", 1_000);
    expect(readPrivyOriginDecisionCache(href, 1_000 + 60_000)).toBe("allowed");
  });

  it("ignores expired or mismatched cache entries", () => {
    writePrivyOriginDecisionCache("http://127.0.0.1:3461/", "allowed", 1_000);
    expect(readPrivyOriginDecisionCache("http://127.0.0.1:3461/", 1_000 + 6 * 60_000)).toBeNull();
    expect(readPrivyOriginDecisionCache("http://localhost:3461/", 1_500)).toBeNull();
  });
});

describe("logging-out latch concurrency", () => {
  it("shares a single latch across subscribers (Strict Mode safe)", async () => {
    const { subscribeAuthLoggingOut } = await import("./authLifecycle");
    const seen: boolean[] = [];
    const unsubA = subscribeAuthLoggingOut(() => seen.push(getAuthLoggingOut()));
    const unsubB = subscribeAuthLoggingOut(() => seen.push(getAuthLoggingOut()));
    setAuthLoggingOut(true);
    setAuthLoggingOut(true); // idempotent — no duplicate notifications
    setAuthLoggingOut(false);
    unsubA();
    unsubB();
    expect(seen).toEqual([true, true, false, false]);
    expect(getAuthLoggingOut()).toBe(false);
  });
});
