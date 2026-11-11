/**
 * Fail-closed activation for the DEV-only synthetic Studio harness (G5-B4A1).
 * Flag alone is never sufficient. Production always denies.
 */

export const STUDIO_SYNTHETIC_HARNESS_FLAG = "MOC_STUDIO_SYNTHETIC_HARNESS";
export const STUDIO_SYNTHETIC_RUN_ID_FLAG = "MOC_STUDIO_SYNTHETIC_RUN_ID";
export const STUDIO_SYNTHETIC_LOOPBACK_FLAG = "MOC_DEV_LOOPBACK_LISTENER";

export type StudioSyntheticGuardDenial = {
  ok: false;
  status: 403 | 503;
  reason: string;
};

export type StudioSyntheticGuardAllow = {
  ok: true;
  runId: string;
};

export type StudioSyntheticGuardInput = {
  enabled: string | undefined;
  nodeEnv: string | undefined;
  host: string | null;
  /** If present, treated as ambiguous / non-local evidence → deny. */
  forwardedHost: string | null;
  databaseUrl: string | undefined;
  /** Must be "1" — set only when Next is bound to loopback by the operator/harness. */
  loopbackListener: string | undefined;
  runId: string | undefined;
};

export function guardStudioSyntheticHarness(
  input: StudioSyntheticGuardInput
): StudioSyntheticGuardAllow | StudioSyntheticGuardDenial {
  if (input.nodeEnv === "production") {
    return { ok: false, status: 403, reason: "PRODUCTION_FORBIDDEN" };
  }
  if (input.enabled !== "1") {
    return { ok: false, status: 503, reason: "HARNESS_DISABLED" };
  }
  if (input.loopbackListener !== "1") {
    return { ok: false, status: 403, reason: "LOOPBACK_LISTENER_UNCONFIRMED" };
  }
  // Next.js may set x-forwarded-host even on loopback. Never treat it as proof of
  // locality; only allow when the value itself is an approved local host and does
  // not disagree with an approved Host. Non-local / mismatched forwarded → deny.
  if (!isApprovedLocalHost(input.host)) {
    return { ok: false, status: 403, reason: "HOST_NOT_LOCAL" };
  }
  if (input.forwardedHost && input.forwardedHost.trim()) {
    if (!isApprovedLocalHost(input.forwardedHost)) {
      return { ok: false, status: 403, reason: "FORWARDED_HOST_REJECTED" };
    }
    // Host and forwarded must both be approved local; do not require identical
    // spellings (localhost vs 127.0.0.1) because Next may normalize differently.
  }
  const db = assertApprovedDevDatabaseUrl(input.databaseUrl);
  if (!db.ok) {
    return { ok: false, status: 403, reason: db.reason };
  }
  const runId = input.runId?.trim() ?? "";
  if (!runId || runId.length < 8) {
    return { ok: false, status: 503, reason: "RUN_ID_REQUIRED" };
  }
  if (!/^[a-zA-Z0-9._:-]+$/.test(runId)) {
    return { ok: false, status: 403, reason: "RUN_ID_INVALID" };
  }
  return { ok: true, runId };
}

export function normalizeHostName(host: string | null): string {
  if (!host) return "";
  const value = host.trim().toLowerCase();
  if (value.startsWith("[")) {
    const end = value.indexOf("]");
    return end > 0 ? value.slice(1, end) : "";
  }
  return value.split(":")[0] ?? "";
}

export function isApprovedLocalHost(host: string | null): boolean {
  const name = normalizeHostName(host);
  return name === "localhost" || name === "127.0.0.1" || name === "::1";
}

export function assertApprovedDevDatabaseUrl(
  databaseUrl: string | undefined
): { ok: true } | { ok: false; reason: string } {
  const raw = (databaseUrl ?? "").trim().replace(/^['"]|['"]$/g, "");
  if (!raw) return { ok: false, reason: "DATABASE_URL_MISSING" };
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return { ok: false, reason: "DATABASE_URL_INVALID" };
  }
  const host = u.hostname;
  const port = u.port || "5432";
  const db = u.pathname.replace(/^\//, "").split("?")[0];
  if (host !== "127.0.0.1" && host !== "localhost") {
    return { ok: false, reason: "DATABASE_HOST_NOT_LOCAL" };
  }
  if (port !== "5434") {
    return { ok: false, reason: "DATABASE_PORT_NOT_DEV" };
  }
  if (db !== "moc_pilot_identity") {
    return { ok: false, reason: "DATABASE_NAME_NOT_DEV" };
  }
  return { ok: true };
}

/**
 * Synthetic Actors for this harness must be G5-prefixed and include the run id.
 * Never accept CLEAVER or client-chosen actors.
 */
export function isAuthorizedSyntheticHarnessActor(
  actorRef: string,
  runId: string
): boolean {
  const ref = actorRef?.trim() ?? "";
  const run = runId?.trim() ?? "";
  if (!ref || !run) return false;
  if (/cleaver/i.test(ref)) return false;
  if (!ref.startsWith("moc:actor:g5")) return false;
  if (!ref.includes(run)) return false;
  return true;
}

/** Reject client-supplied identity selectors on harness requests. */
export function hasForbiddenIdentityOverrides(input: {
  url: string;
  headerActorRef: string | null;
  bodyKeys?: string[];
}): boolean {
  let u: URL;
  try {
    u = new URL(input.url, "http://127.0.0.1");
  } catch {
    return true;
  }
  if (u.searchParams.has("actorRef")) return true;
  if (u.searchParams.has("artistProfileId")) return true;
  if (input.headerActorRef && input.headerActorRef.trim()) return true;
  const keys = input.bodyKeys ?? [];
  if (keys.includes("actorRef") || keys.includes("artistProfileId")) return true;
  return false;
}
