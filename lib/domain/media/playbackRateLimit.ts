/**
 * Process-local guard for PREVIEW playback grant issuance (D6-G3).
 * Mirrors studio/simulation limiters — not a distributed production limiter.
 */

import { maxPlaybackGrantsPerActorPerMinute } from "./limits";

const WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();

export function assertMediaPlaybackRateLimit(actorRef: string, now = Date.now()): void {
  const key = actorRef.trim();
  if (!key) throw new Error("RATE_LIMITED");
  const max = maxPlaybackGrantsPerActorPerMinute();
  const recent = (hits.get(key) ?? []).filter((at) => now - at < WINDOW_MS);
  if (recent.length >= max) {
    hits.set(key, recent);
    throw new Error("RATE_LIMITED");
  }
  recent.push(now);
  hits.set(key, recent);
}

export function resetMediaPlaybackRateLimit(): void {
  hits.clear();
}
