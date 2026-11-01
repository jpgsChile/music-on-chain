/**
 * Pure auth UI lifecycle helpers for LOGIN → STUDIO → LOGOUT → LOGIN
 * without a full page reload. No tokens or PII.
 */

export type PrivyOriginUiStatus = "checking" | "allowed" | "blocked" | "unknown";

export type AuthConnectGate =
  | "logging_out"
  | "waiting_ready"
  | "checking_origin"
  | "origin_blocked"
  | "origin_unknown"
  | "ready_timed_out"
  | "can_connect";

export type StudioGatePhase =
  | "logging_out"
  | "waiting"
  | "wait_timed_out"
  | "disconnected"
  | "session_error"
  | "authenticated";

export type SessionPostOutcome = {
  ok: boolean;
  status: number;
  error: string | null;
  hasBinding: boolean;
  hasAccessToken: boolean;
};

/** Whether the connect selector may call Privy login(). */
export function resolveAuthConnectGate(input: {
  loggingOut: boolean;
  ready: boolean;
  readyTimedOut: boolean;
  origin: PrivyOriginUiStatus;
}): AuthConnectGate {
  if (input.loggingOut) return "logging_out";
  if (input.readyTimedOut) return "ready_timed_out";
  if (input.origin === "blocked") return "origin_blocked";
  if (input.origin === "unknown") return "origin_unknown";
  if (input.origin === "checking") return "checking_origin";
  if (!input.ready) return "waiting_ready";
  return "can_connect";
}

export function canInvokePrivyLogin(gate: AuthConnectGate): boolean {
  return gate === "can_connect";
}

/** Soft recovery action — never a full document reload. */
export type AuthRecoveryAction = "retry_origin" | "reset_ready_wait" | "logout_and_reset" | "retry_session";

export function connectRecoveryAction(gate: AuthConnectGate): AuthRecoveryAction | null {
  if (gate === "ready_timed_out") return "reset_ready_wait";
  if (gate === "origin_blocked" || gate === "origin_unknown") return "retry_origin";
  return null;
}

export function resolveStudioGatePhase(input: {
  loggingOut: boolean;
  ready: boolean;
  authenticated: boolean;
  sessionLoading: boolean;
  sessionError: string | null;
  hasBinding: boolean;
  waitTimedOut: boolean;
}): StudioGatePhase {
  if (input.loggingOut) return "logging_out";
  const waiting = !input.ready || (input.authenticated && input.sessionLoading);
  if (input.waitTimedOut && waiting) return "wait_timed_out";
  if (waiting) return "waiting";
  if (!input.authenticated) return "disconnected";
  if (input.sessionError || !input.hasBinding) return "session_error";
  return "authenticated";
}

export function studioRecoveryAction(phase: StudioGatePhase): AuthRecoveryAction | null {
  if (phase === "wait_timed_out") return "logout_and_reset";
  if (phase === "session_error") return "logout_and_reset";
  return null;
}

/**
 * One client retry is allowed for transport / first-token races after re-login.
 * Signature verification is still enforced server-side; this does not skip C-BIND.
 */
export function shouldRetrySessionPost(outcome: SessionPostOutcome, alreadyRetried: boolean): boolean {
  if (alreadyRetried || outcome.ok) return false;
  if (!outcome.hasAccessToken) return true;
  if (outcome.status === 503) return true;
  return (
    outcome.error === "JWKS_UNAVAILABLE" ||
    outcome.error === "INVALID_TOKEN" ||
    outcome.error === "UNAUTHENTICATED"
  );
}

/** After logout, UI must show the disconnected selector — never a stale loading flag. */
export function disconnectedSessionState(): {
  loading: boolean;
  binding: null;
  error: null;
} {
  return { loading: false, binding: null, error: null };
}

export type LogoutStepResult = "ok" | "server_error" | "privy_error";

export function summarizeLogoutResults(mocRevoked: boolean, privyCleared: boolean): {
  moc: LogoutStepResult;
  privy: LogoutStepResult;
  uiMayReconnect: boolean;
} {
  return {
    moc: mocRevoked ? "ok" : "server_error",
    privy: privyCleared ? "ok" : "privy_error",
    // UI reconnect is allowed once Privy logout finished or failed closed;
    // a server revoke miss must not leave the selector permanently blocked.
    uiMayReconnect: true,
  };
}

/** Fail-closed: only treat MOC logout as revoked when the server confirms actor sessions cleared. */
export function mocLogoutRevocationConfirmed(
  status: number,
  body: { ok?: unknown; mocSessionsRevoked?: unknown },
): boolean {
  return status === 200 && body.ok === true && body.mocSessionsRevoked === true;
}

const ORIGIN_CACHE_TTL_MS = 5 * 60 * 1000;

type OriginCacheEntry = {
  href: string;
  status: Exclude<PrivyOriginUiStatus, "checking">;
  at: number;
};

let originDecisionCache: OriginCacheEntry | null = null;

/** Test seam — clears the in-memory origin decision cache. */
export function clearPrivyOriginDecisionCache(): void {
  originDecisionCache = null;
}

export function readPrivyOriginDecisionCache(
  href: string,
  now = Date.now(),
): Exclude<PrivyOriginUiStatus, "checking"> | null {
  if (!originDecisionCache) return null;
  if (originDecisionCache.href !== href) return null;
  if (now - originDecisionCache.at > ORIGIN_CACHE_TTL_MS) return null;
  return originDecisionCache.status;
}

export function writePrivyOriginDecisionCache(
  href: string,
  status: Exclude<PrivyOriginUiStatus, "checking">,
  now = Date.now(),
): void {
  originDecisionCache = { href, status, at: now };
}

/** Logging-out latch shared across useAuth callers (nav + studio). */
let loggingOutLatch = false;
const loggingOutListeners = new Set<() => void>();

export function getAuthLoggingOut(): boolean {
  return loggingOutLatch;
}

export function subscribeAuthLoggingOut(listener: () => void): () => void {
  loggingOutListeners.add(listener);
  return () => {
    loggingOutListeners.delete(listener);
  };
}

export function setAuthLoggingOut(value: boolean): void {
  if (loggingOutLatch === value) return;
  loggingOutLatch = value;
  for (const listener of loggingOutListeners) listener();
}
