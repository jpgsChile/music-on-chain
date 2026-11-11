/**
 * Server-side publish policy activation (D-G4-01…07) and HTTP publish gate.
 *
 * D-G4 decisions are ACCEPTED (CTO 2026-11-05, DEV). Domain evaluation may run.
 * HTTP publish for end users remains inactive until an explicit B6+ enablement —
 * not via client flags, headers, query, or public env.
 */

import { D_G4_DECISION_STATUS, areDG4DecisionsAccepted } from "./publishPolicy";

let acceptedForTests = false;
let httpPublishForTests = false;

/** Test-only. Never callable from HTTP handlers as a client-controlled switch. */
export function setPublishPolicyAcceptedForTests(accepted: boolean): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("TEST_ONLY");
  }
  acceptedForTests = accepted;
}

export function resetPublishPolicyAcceptedForTests(): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("TEST_ONLY");
  }
  acceptedForTests = false;
}

/** Test-only override for HTTP publish endpoint (B6 simulations). */
export function setHttpPublishEndpointEnabledForTests(enabled: boolean): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("TEST_ONLY");
  }
  httpPublishForTests = enabled;
}

export function resetHttpPublishEndpointEnabledForTests(): void {
  if (process.env.NODE_ENV !== "test") {
    throw new Error("TEST_ONLY");
  }
  httpPublishForTests = false;
}

/**
 * Domain: may publishService / evaluatePublishPolicy treat D-G4 rules as ACCEPTED?
 */
export function isPublishPolicyFormallyAccepted(): boolean {
  if (areDG4DecisionsAccepted()) return true;
  if (process.env.NODE_ENV === "test") {
    return acceptedForTests;
  }
  void D_G4_DECISION_STATUS;
  return false;
}

/**
 * HTTP POST /api/releases/:id/publish for end users.
 *
 * Fail-closed by default. Activation candidate (not enabled):
 * - production always returns false, before any other signal;
 * - isolated tests may opt in only via `setHttpPublishEndpointEnabledForTests`;
 * - a future DEV enablement needs both this server constant and the
 *   non-public process env `MOC_HTTP_PUBLISH_DEV=1`, and only when
 *   `NODE_ENV=development`.
 * Client body, query, headers, and `NEXT_PUBLIC_*` cannot enable it.
 * Rollback is flipping the constant back to false and unsetting the env.
 * No migration is involved.
 */
export const HTTP_PUBLISH_ENDPOINT_STATUS = "INACTIVE_PENDING_ACTIVATION" as const;

/** Server constant. Not a request parameter. G4-B6B restored this to false after the live DEV window. */
export const HTTP_PUBLISH_DEV_ACTIVATION: boolean = false;

export function isHttpPublishEndpointEnabled(): boolean {
  if (process.env.NODE_ENV === "production") return false;
  if (process.env.NODE_ENV === "test" && httpPublishForTests) return true;
  if (process.env.NODE_ENV !== "development") return false;
  if (HTTP_PUBLISH_DEV_ACTIVATION !== true) return false;
  return process.env.MOC_HTTP_PUBLISH_DEV === "1";
}

/** Structured audit of ignored client bypass attempts. No secrets, no hashes. */
export function auditHttpPublishBypassAttempt(input: {
  releaseId: string;
  clientTriedBypass: boolean;
}): void {
  if (!input.clientTriedBypass) return;
  console.info(
    JSON.stringify({
      event: "publish_http_bypass_ignored",
      releaseId: input.releaseId,
      endpoint: HTTP_PUBLISH_ENDPOINT_STATUS,
    })
  );
}
