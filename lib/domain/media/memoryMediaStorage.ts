/**
 * In-memory MediaStoragePort for unit/integration tests (no R2 credentials).
 */

import { MediaDomainError } from "./errors";
import type {
  IntegrityExpectation,
  MediaStoragePort,
  ObjectMetadata,
  ReadGrant,
  ReadGrantOptions,
  UploadGrant,
  UploadIntent,
} from "./port";

type Stored = {
  bytes: Buffer;
  contentType: string;
};

export function createMemoryMediaStorage(): MediaStoragePort & {
  put(key: string, bytes: Buffer, contentType: string): void;
  keys(): string[];
} {
  const bag = new Map<string, Stored>();

  return {
    put(key, bytes, contentType) {
      bag.set(key, { bytes, contentType });
    },
    keys() {
      return [...bag.keys()];
    },
    async createUploadIntent(input: UploadIntent): Promise<UploadGrant> {
      return {
        objectKey: input.objectKey,
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
        transport: {
          mode: "presigned_put",
          url: `memory://upload/${input.objectKey}`,
          headers: {
            "Content-Type": input.contentType,
            "Content-Length": String(input.sizeBytes),
          },
        },
      };
    },
    async verifyUploadedObject(
      key: string,
      expected: IntegrityExpectation,
    ): Promise<ObjectMetadata> {
      const row = bag.get(key);
      if (!row) {
        throw new MediaDomainError("MEDIA_NOT_FOUND", "object missing", 404);
      }
      const { createHash } = await import("node:crypto");
      const sha256Hex = createHash("sha256").update(row.bytes).digest("hex");
      if (expected.sizeBytes != null && expected.sizeBytes !== row.bytes.length) {
        throw new MediaDomainError("MEDIA_INTEGRITY_MISMATCH", "size", 409);
      }
      if (expected.sha256Hex && expected.sha256Hex.toLowerCase() !== sha256Hex) {
        throw new MediaDomainError("MEDIA_INTEGRITY_MISMATCH", "sha256", 409);
      }
      return {
        objectKey: key,
        contentType: row.contentType,
        sizeBytes: row.bytes.length,
        sha256Hex,
        etag: null,
        lastModified: new Date().toISOString(),
      };
    },
    async createReadGrant(
      key: string,
      ttl: number,
      options?: ReadGrantOptions,
    ): Promise<ReadGrant> {
      const row = bag.get(key);
      if (!row) {
        throw new MediaDomainError("MEDIA_NOT_FOUND", "object missing", 404);
      }
      if (!Number.isFinite(ttl) || ttl <= 0) {
        throw new MediaDomainError("MEDIA_INTENT_INVALID", "Invalid read grant TTL", 400);
      }
      const expiresAt = new Date(Date.now() + ttl * 1000).toISOString();
      return {
        // Test-only capability URL — not a public CDN object.
        url: `memory://read/${encodeURIComponent(key)}?exp=${encodeURIComponent(expiresAt)}`,
        expiresAt,
        contentType: options?.contentType || row.contentType,
      };
    },
    async deleteObject(key: string): Promise<void> {
      bag.delete(key);
    },
  };
}
