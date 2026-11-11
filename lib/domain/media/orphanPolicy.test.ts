import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { createMemoryMediaStorage } from "./memoryMediaStorage";
import { listOrphanCandidates, reconcileOrphanUploads } from "./orphanPolicy";

async function seed(client: PrismaClient) {
  await client.actor.create({ data: { actorRef: "actor-orphan" } });
  await client.artistProfile.create({
    data: { id: "profile-orphan", actorRef: "actor-orphan", artisticName: "Orphan Test" },
  });
  const old = new Date(Date.now() - 48 * 60 * 60 * 1000);
  await client.mediaAsset.create({
    data: {
      id: "ma_orphan_old",
      artistProfileId: "profile-orphan",
      createdByActorRef: "actor-orphan",
      storageKey: "profiles/profile-orphan/COVER/x/v1/aa",
      mediaKind: "COVER",
      contentType: "image/png",
      sizeBytes: 10n,
      declaredSha256: "a".repeat(64),
      uploadStatus: "PENDING",
      createdAt: old,
      updatedAt: old,
    },
  });
  await client.mediaAsset.create({
    data: {
      id: "ma_ready",
      artistProfileId: "profile-orphan",
      createdByActorRef: "actor-orphan",
      storageKey: "profiles/profile-orphan/COVER/y/v1/bb",
      mediaKind: "COVER",
      contentType: "image/png",
      sizeBytes: 10n,
      declaredSha256: "b".repeat(64),
      verifiedSha256: "b".repeat(64),
      uploadStatus: "READY",
    },
  });
}

describe("orphanPolicy", { timeout: 20_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
  });

  it("lists aged incomplete assets and never READY", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seed(client);
    const list = await listOrphanCandidates(client, { minAgeMs: 24 * 60 * 60 * 1000 });
    expect(list.map((c) => c.mediaAssetId)).toEqual(["ma_orphan_old"]);
  });

  it("dry-run does not mutate; destructive requires DEV confirmation", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seed(client);
    const storage = createMemoryMediaStorage();
    storage.put("profiles/profile-orphan/COVER/x/v1/aa", Buffer.from("x"), "image/png");

    const dry = await reconcileOrphanUploads({
      client,
      storage,
      dryRun: true,
      cfg: { minAgeMs: 24 * 60 * 60 * 1000 },
    });
    expect(dry.softDeleted).toBe(0);
    expect(dry.scanned).toBe(1);

    await expect(
      reconcileOrphanUploads({
        client,
        storage,
        dryRun: false,
        cfg: { minAgeMs: 1, confirmDevEnvironment: false, allowStorageDelete: true },
      }),
    ).rejects.toThrow("ORPHAN_CLEANUP_REQUIRES_DEV_CONFIRMATION");

    const cleaned = await reconcileOrphanUploads({
      client,
      storage,
      dryRun: false,
      cfg: {
        minAgeMs: 1,
        confirmDevEnvironment: true,
        allowStorageDelete: true,
      },
    });
    expect(cleaned.softDeleted).toBe(1);
    expect(cleaned.storageDeleted).toBe(1);
    const ready = await client.mediaAsset.findUnique({ where: { id: "ma_ready" } });
    expect(ready?.uploadStatus).toBe("READY");
  });
});
