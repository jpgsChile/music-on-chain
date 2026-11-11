import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { createMemoryMediaStorage } from "./memoryMediaStorage";
import { completeMediaUpload, createMediaUploadIntent } from "./uploadService";
import { MediaDomainError } from "./errors";

async function seedActorAndProfile(client: PrismaClient, actorRef: string, profileId: string) {
  await client.actor.create({ data: { actorRef } });
  await client.artistProfile.create({
    data: {
      id: profileId,
      actorRef,
      artisticName: "Test Band",
    },
  });
}

describe("createMediaUploadIntent / completeMediaUpload — G2", { timeout: 30_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  it("creates PENDING asset, verifies SHA-256, reaches READY", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedActorAndProfile(client, "actor-a", "profile-a");

    const storage = createMemoryMediaStorage();
    const bytes = Buffer.from("cover-bytes-xyz");
    const sha = createHash("sha256").update(bytes).digest("hex");

    const { asset, grant } = await createMediaUploadIntent(
      {
        artistProfileId: "profile-a",
        actorRef: "actor-a",
        mediaKind: "COVER",
        contentType: "image/png",
        sizeBytes: bytes.length,
        sha256Hex: sha,
        idempotencyKey: "idem-1",
      },
      storage,
      client,
    );
    expect(asset.uploadStatus).toBe("PENDING");
    expect(grant.objectKey).toContain("profiles/profile-a/COVER/");

    storage.put(grant.objectKey, bytes, "image/png");

    const ready = await completeMediaUpload(
      {
        mediaAssetId: asset.id,
        artistProfileId: "profile-a",
        actorRef: "actor-a",
      },
      storage,
      client,
    );
    expect(ready.uploadStatus).toBe("READY");
    expect(ready.verifiedSha256).toBe(sha);

    const again = await completeMediaUpload(
      {
        mediaAssetId: asset.id,
        artistProfileId: "profile-a",
        actorRef: "actor-a",
      },
      storage,
      client,
    );
    expect(again.uploadStatus).toBe("READY");
  });

  it("rejects cross-profile complete", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedActorAndProfile(client, "actor-a", "profile-a");
    await seedActorAndProfile(client, "actor-b", "profile-b");

    const storage = createMemoryMediaStorage();
    const bytes = Buffer.from("x");
    const sha = createHash("sha256").update(bytes).digest("hex");
    const { asset, grant } = await createMediaUploadIntent(
      {
        artistProfileId: "profile-a",
        actorRef: "actor-a",
        mediaKind: "COVER",
        contentType: "image/jpeg",
        sizeBytes: bytes.length,
        sha256Hex: sha,
      },
      storage,
      client,
    );
    storage.put(grant.objectKey, bytes, "image/jpeg");

    await expect(
      completeMediaUpload(
        {
          mediaAssetId: asset.id,
          artistProfileId: "profile-b",
          actorRef: "actor-b",
        },
        storage,
        client,
      ),
    ).rejects.toMatchObject({ code: "MEDIA_FORBIDDEN" });
  });

  it("rejects wrong hash and marks FAILED", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedActorAndProfile(client, "actor-a", "profile-a");

    const storage = createMemoryMediaStorage();
    const bytes = Buffer.from("real-bytes");
    const wrongSha = createHash("sha256").update("other").digest("hex");
    const { asset, grant } = await createMediaUploadIntent(
      {
        artistProfileId: "profile-a",
        actorRef: "actor-a",
        mediaKind: "COVER",
        contentType: "image/webp",
        sizeBytes: bytes.length,
        sha256Hex: wrongSha,
      },
      storage,
      client,
    );
    storage.put(grant.objectKey, bytes, "image/webp");

    await expect(
      completeMediaUpload(
        {
          mediaAssetId: asset.id,
          artistProfileId: "profile-a",
          actorRef: "actor-a",
        },
        storage,
        client,
      ),
    ).rejects.toBeInstanceOf(MediaDomainError);

    const row = await client.mediaAsset.findUnique({ where: { id: asset.id } });
    expect(row?.uploadStatus).toBe("FAILED");
  });

  it("rejects oversized and disallowed MIME", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedActorAndProfile(client, "actor-a", "profile-a");
    const storage = createMemoryMediaStorage();
    const sha = createHash("sha256").update("a").digest("hex");

    await expect(
      createMediaUploadIntent(
        {
          artistProfileId: "profile-a",
          actorRef: "actor-a",
          mediaKind: "COVER",
          contentType: "application/pdf",
          sizeBytes: 100,
          sha256Hex: sha,
        },
        storage,
        client,
      ),
    ).rejects.toMatchObject({ code: "MEDIA_CONTENT_TYPE_REJECTED" });

    await expect(
      createMediaUploadIntent(
        {
          artistProfileId: "profile-a",
          actorRef: "actor-a",
          mediaKind: "COVER",
          contentType: "image/png",
          sizeBytes: 50 * 1024 * 1024,
          sha256Hex: sha,
        },
        storage,
        client,
      ),
    ).rejects.toMatchObject({ code: "MEDIA_SIZE_REJECTED" });
  });

  it("isolates two profiles on the same storage port", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedActorAndProfile(client, "actor-a", "profile-a");
    await seedActorAndProfile(client, "actor-b", "profile-b");
    const storage = createMemoryMediaStorage();

    const bytesA = Buffer.from("a-cover");
    const bytesB = Buffer.from("b-cover");
    const shaA = createHash("sha256").update(bytesA).digest("hex");
    const shaB = createHash("sha256").update(bytesB).digest("hex");

    const a = await createMediaUploadIntent(
      {
        artistProfileId: "profile-a",
        actorRef: "actor-a",
        mediaKind: "COVER",
        contentType: "image/png",
        sizeBytes: bytesA.length,
        sha256Hex: shaA,
      },
      storage,
      client,
    );
    const b = await createMediaUploadIntent(
      {
        artistProfileId: "profile-b",
        actorRef: "actor-b",
        mediaKind: "COVER",
        contentType: "image/png",
        sizeBytes: bytesB.length,
        sha256Hex: shaB,
      },
      storage,
      client,
    );
    expect(a.grant.objectKey).not.toBe(b.grant.objectKey);
    storage.put(a.grant.objectKey, bytesA, "image/png");
    storage.put(b.grant.objectKey, bytesB, "image/png");

    const readyA = await completeMediaUpload(
      { mediaAssetId: a.asset.id, artistProfileId: "profile-a", actorRef: "actor-a" },
      storage,
      client,
    );
    const readyB = await completeMediaUpload(
      { mediaAssetId: b.asset.id, artistProfileId: "profile-b", actorRef: "actor-b" },
      storage,
      client,
    );
    expect(readyA.verifiedSha256).toBe(shaA);
    expect(readyB.verifiedSha256).toBe(shaB);
  });
});
