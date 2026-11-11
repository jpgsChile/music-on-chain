/** Localhost-only gate for the temporary D6-G3 media playback harness. */

export function guardMediaPlaybackHarness(input: {
  enabled: string | undefined;
  nodeEnv: string | undefined;
  host: string | null;
}): { ok: true } | { ok: false; status: 403 | 503; reason: string } {
  if (input.nodeEnv === "production") {
    return { ok: false, status: 403, reason: "PRODUCTION_FORBIDDEN" };
  }
  if (input.enabled !== "1") {
    return { ok: false, status: 503, reason: "HARNESS_DISABLED" };
  }
  if (!isLocalHost(input.host)) {
    return { ok: false, status: 403, reason: "HOST_NOT_LOCAL" };
  }
  return { ok: true };
}

function isLocalHost(host: string | null): boolean {
  if (!host) return false;
  const value = host.trim().toLowerCase();
  const name = value.startsWith("[")
    ? value.slice(1, value.indexOf("]"))
    : (value.split(":")[0] ?? "");
  return name === "localhost" || name === "127.0.0.1" || name === "::1";
}
