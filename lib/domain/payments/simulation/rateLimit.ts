/**
 * Process-local guard for the simulated payment routes.
 * It is not a distributed limiter. That choice stays with the CTO, as in studio.
 */

const WINDOW_MS = 60_000;
const MAX_HITS = 30;
const hits = new Map<string, number[]>();

export function assertSimulationRateLimit(actorRef: string, now = Date.now()): void {
  const recent = (hits.get(actorRef) ?? []).filter((at) => now - at < WINDOW_MS);
  if (recent.length >= MAX_HITS) {
    hits.set(actorRef, recent);
    throw new Error("RATE_LIMITED");
  }
  recent.push(now);
  hits.set(actorRef, recent);
}

export function resetSimulationRateLimit(): void {
  hits.clear();
}
