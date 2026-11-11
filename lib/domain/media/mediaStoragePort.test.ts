import { readFileSync } from "node:fs";
import path from "node:path";
import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { MEDIA_KINDS, MediaDomainError } from "./index";
import { createMemoryMediaStorage } from "./memoryMediaStorage";
import { assertMediaStatusTransition } from "./statusTransitions";
import type { UploadIntent } from "./port";

describe("MediaStoragePort — G1/G2 domain contract", () => {
  it("exposes MASTER, PREVIEW, COVER kinds", () => {
    expect(MEDIA_KINDS).toEqual(["MASTER", "PREVIEW", "COVER"]);
  });

  it("supports upload intent → put → verify → delete via memory adapter", async () => {
    const port = createMemoryMediaStorage();
    const bytes = Buffer.from("hello-preview");
    const sha256Hex = createHash("sha256").update(bytes).digest("hex");
    const intent: UploadIntent = {
      artistProfileId: "profile-1",
      actorRef: "actor-a",
      mediaKind: "PREVIEW",
      contentType: "audio/mpeg",
      sizeBytes: bytes.length,
      sha256Hex,
      objectKey: "profiles/profile-1/PREVIEW/asset1/v1/ab",
    };

    const grant = await port.createUploadIntent(intent);
    expect(grant.objectKey).toBe(intent.objectKey);
    expect(grant.transport.mode).toBe("presigned_put");

    await expect(
      port.verifyUploadedObject(grant.objectKey, { sha256Hex }),
    ).rejects.toMatchObject({ code: "MEDIA_NOT_FOUND" });

    port.put(grant.objectKey, bytes, intent.contentType);

    const meta = await port.verifyUploadedObject(grant.objectKey, {
      sha256Hex,
      sizeBytes: bytes.length,
    });
    expect(meta.sha256Hex).toBe(sha256Hex);

    const read = await port.createReadGrant(grant.objectKey, 60, {
      contentType: intent.contentType,
    });
    expect(read.url).toContain("memory://read/");
    expect(read.contentType).toBe("audio/mpeg");
    expect(Date.parse(read.expiresAt)).toBeGreaterThan(Date.now());

    await port.deleteObject(grant.objectKey);
    await expect(
      port.verifyUploadedObject(grant.objectKey, { sha256Hex }),
    ).rejects.toMatchObject({ code: "MEDIA_NOT_FOUND" });
  });

  it("enforces status transitions", () => {
    expect(() => assertMediaStatusTransition("PENDING", "READY")).toThrow(MediaDomainError);
    expect(() => assertMediaStatusTransition("PENDING", "UPLOADED")).not.toThrow();
    expect(() => assertMediaStatusTransition("VERIFYING", "READY")).not.toThrow();
  });

  it("keeps domain media sources free of vendor SDK imports", () => {
    const dir = path.join(process.cwd(), "lib/domain/media");
    for (const file of ["port.ts", "types.ts", "errors.ts", "index.ts", "uploadService.ts"]) {
      const src = readFileSync(path.join(dir, file), "utf8");
      expect(src).not.toMatch(/from ["']@aws-sdk|from ["'][^"']*cloudflare|S3Client/);
    }
  });
});
