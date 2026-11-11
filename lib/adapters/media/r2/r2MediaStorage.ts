/**
 * Cloudflare R2 adapter implementing MediaStoragePort (S3-compatible).
 * D6-G3: createReadGrant issues short-lived private GET URLs (no permanent public ACL).
 */

import { createHash } from "node:crypto";
import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { MediaDomainError } from "@/lib/domain/media/errors";
import type {
  IntegrityExpectation,
  MediaStoragePort,
  ObjectMetadata,
  ReadGrant,
  ReadGrantOptions,
  UploadGrant,
  UploadIntent,
} from "@/lib/domain/media/port";
import { intentTtlSeconds } from "@/lib/domain/media/limits";
import type { R2Config } from "./config";

async function streamToSha256(
  body: AsyncIterable<Uint8Array> | ReadableStream | undefined,
): Promise<{ sha256Hex: string; sizeBytes: number }> {
  if (!body) {
    return { sha256Hex: createHash("sha256").update("").digest("hex"), sizeBytes: 0 };
  }
  const hash = createHash("sha256");
  let sizeBytes = 0;
  if (Symbol.asyncIterator in Object(body)) {
    for await (const chunk of body as AsyncIterable<Uint8Array>) {
      const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
      hash.update(buf);
      sizeBytes += buf.length;
    }
  } else if (typeof (body as ReadableStream).getReader === "function") {
    const reader = (body as ReadableStream<Uint8Array>).getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (value) {
        hash.update(value);
        sizeBytes += value.byteLength;
      }
    }
  } else {
    throw new MediaDomainError("MEDIA_PROVIDER_UNAVAILABLE", "Unsupported object body", 502);
  }
  return { sha256Hex: hash.digest("hex"), sizeBytes };
}

function createClient(config: R2Config): S3Client {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    credentials: {
      accessKeyId: config.accessKeyId,
      secretAccessKey: config.secretAccessKey,
    },
    forcePathStyle: true,
  });
}

export function createR2MediaStorage(config: R2Config): MediaStoragePort {
  const client = createClient(config);

  return {
    async createUploadIntent(input: UploadIntent): Promise<UploadGrant> {
      if (!input.objectKey?.trim()) {
        throw new MediaDomainError("MEDIA_INTENT_INVALID", "objectKey required", 400);
      }
      const expiresIn = intentTtlSeconds();
      const command = new PutObjectCommand({
        Bucket: config.bucket,
        Key: input.objectKey,
        ContentType: input.contentType,
        ContentLength: input.sizeBytes,
      });
      const url = await getSignedUrl(client, command, { expiresIn });
      return {
        objectKey: input.objectKey,
        expiresAt: new Date(Date.now() + expiresIn * 1000).toISOString(),
        transport: {
          mode: "presigned_put",
          url,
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
      try {
        const head = await client.send(
          new HeadObjectCommand({ Bucket: config.bucket, Key: key }),
        );
        const contentType = head.ContentType ?? "";
        const reportedSize = Number(head.ContentLength ?? 0);

        if (expected.sizeBytes != null && reportedSize !== expected.sizeBytes) {
          throw new MediaDomainError(
            "MEDIA_INTEGRITY_MISMATCH",
            "Stored size does not match intent",
            409,
          );
        }

        const got = await client.send(
          new GetObjectCommand({ Bucket: config.bucket, Key: key }),
        );
        const { sha256Hex, sizeBytes: hashedSize } = await streamToSha256(
          got.Body as AsyncIterable<Uint8Array> | undefined,
        );

        if (expected.sizeBytes != null && hashedSize !== expected.sizeBytes) {
          throw new MediaDomainError(
            "MEDIA_INTEGRITY_MISMATCH",
            "Hashed size does not match intent",
            409,
          );
        }
        if (
          expected.sha256Hex &&
          expected.sha256Hex.toLowerCase() !== sha256Hex.toLowerCase()
        ) {
          throw new MediaDomainError(
            "MEDIA_INTEGRITY_MISMATCH",
            "SHA-256 of stored bytes does not match declared hash",
            409,
          );
        }

        return {
          objectKey: key,
          contentType: contentType || expected.contentType || "application/octet-stream",
          sizeBytes: hashedSize,
          sha256Hex,
          etag: head.ETag ?? null,
          lastModified: head.LastModified?.toISOString() ?? null,
        };
      } catch (e) {
        if (e instanceof MediaDomainError) throw e;
        const name =
          e && typeof e === "object" && "name" in e
            ? String((e as { name: string }).name)
            : "";
        const httpStatus =
          e && typeof e === "object" && "$metadata" in e
            ? (e as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode
            : undefined;
        if (name === "NotFound" || name === "NoSuchKey" || httpStatus === 404) {
          throw new MediaDomainError("MEDIA_NOT_FOUND", "Object not found in storage", 404);
        }
        throw new MediaDomainError("MEDIA_PROVIDER_UNAVAILABLE", "Storage verify failed", 502);
      }
    },

    async createReadGrant(
      key: string,
      ttlSeconds: number,
      options?: ReadGrantOptions,
    ): Promise<ReadGrant> {
      if (!key?.trim()) {
        throw new MediaDomainError("MEDIA_INTENT_INVALID", "objectKey required", 400);
      }
      if (!Number.isFinite(ttlSeconds) || ttlSeconds <= 0 || ttlSeconds > 300) {
        throw new MediaDomainError("MEDIA_INTENT_INVALID", "Invalid read grant TTL", 400);
      }
      try {
        const command = new GetObjectCommand({
          Bucket: config.bucket,
          Key: key,
          ResponseCacheControl: "private, no-store",
          ...(options?.contentType
            ? { ResponseContentType: options.contentType }
            : {}),
        });
        const url = await getSignedUrl(client, command, { expiresIn: ttlSeconds });
        let contentType = options?.contentType?.trim() || "";
        if (!contentType) {
          try {
            const head = await client.send(
              new HeadObjectCommand({ Bucket: config.bucket, Key: key }),
            );
            contentType = head.ContentType ?? "application/octet-stream";
          } catch {
            contentType = "application/octet-stream";
          }
        }
        return {
          url,
          expiresAt: new Date(Date.now() + ttlSeconds * 1000).toISOString(),
          contentType,
        };
      } catch (e) {
        if (e instanceof MediaDomainError) throw e;
        throw new MediaDomainError(
          "MEDIA_PROVIDER_UNAVAILABLE",
          "Storage read grant failed",
          502,
        );
      }
    },

    async deleteObject(key: string): Promise<void> {
      await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key }));
    },
  };
}

export type { R2Config };
