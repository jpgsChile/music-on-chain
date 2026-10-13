/**
 * Process-local guard for sensitive studio writes.
 * It is not a distributed production limiter. That choice stays with the CTO.
 */

const WINDOW_MS = 60_000;
const MAX_HITS = 30;
const hits = new Map<string, number[]>();

export function assertStudioRateLimit(actorRef: string, now = Date.now()) {
  const recent = (hits.get(actorRef) ?? []).filter((at) => now - at < WINDOW_MS);
  if (recent.length >= MAX_HITS) {
    hits.set(actorRef, recent);
    throw new Error("RATE_LIMITED");
  }
  recent.push(now);
  hits.set(actorRef, recent);
}

export function resetStudioRateLimit() {
  hits.clear();
}
