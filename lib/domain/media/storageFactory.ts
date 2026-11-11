import { createR2MediaStorage, loadR2Config } from "@/lib/adapters/media/r2";
import { MediaDomainError } from "./errors";
import type { MediaStoragePort } from "./port";

let testOverride: MediaStoragePort | null = null;

/** Test-only: bind an in-memory (or fake) port for HTTP route tests. */
export function installMediaStoragePortForTests(port: MediaStoragePort | null) {
  testOverride = port;
}

/**
 * Resolve the active MediaStoragePort.
 * Fail-closed when R2 env is incomplete — never fall back to a public store.
 */
export function resolveMediaStoragePort(): MediaStoragePort {
  if (testOverride) return testOverride;
  const loaded = loadR2Config();
  if (!loaded.ok) {
    throw new MediaDomainError(
      "MEDIA_PROVIDER_UNAVAILABLE",
      `R2 not configured (${loaded.missing.join(", ")})`,
      503,
    );
  }
  return createR2MediaStorage(loaded.config);
}
