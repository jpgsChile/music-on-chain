import { createHash, randomBytes } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { issueActorSession } from "@/lib/auth/actorSession";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { POST as grantPost } from "@/app/api/media/playback/grant/route";
import { installPrismaClient } from "@/lib/db";
import { issuePreviewReadGrant } from "./accessService";
import { createMemoryMediaStorage } from "./memoryMediaStorage";
import { MediaDomainError } from "./errors";
import {
  assertMediaPlaybackRateLimit,
  resetMediaPlaybackRateLimit,
} from "./playbackRateLimit";
import { installMediaStoragePortForTests } from "./storageFactory";
import { createMediaUploadIntent, completeMediaUpload } from "./uploadService";

async function seed(
  client: PrismaClient,
  actorRef: string,
  profileId: string,
  subject: string,
) {
  await client.actor.create({ data: { actorRef } });
  await client.artistProfile.create({
    data: { id: profileId, actorRef, artisticName: "G3 Band" },
  });
  await client.identityBinding.create({
    data: { issuer: "privy", subject, actorRef, status: "VIGENTE" },
  });
  return issueActorSession({ actorRef, issuer: "privy", subject }, client);
}

async function readyPreview(
  client: PrismaClient,
  storage: ReturnType<typeof createMemoryMediaStorage>,
  profileId: string,
  actorRef: string,
) {
  const bytes = Buffer.from("synthetic-preview-audio-g3");
  const sha = createHash("sha256").update(bytes).digest("hex");
  const { asset, grant } = await createMediaUploadIntent(
    {
      artistProfileId: profileId,
      actorRef,
      mediaKind: "PREVIEW",
      contentType: "audio/mpeg",
      sizeBytes: bytes.length,
      sha256Hex: sha,
      idempotencyKey: `g3-${randomBytes(3).toString("hex")}`,
    },
    storage,
    client,
  );
  storage.put(grant.objectKey, bytes, "audio/mpeg");
  await completeMediaUpload(
    { mediaAssetId: asset.id, artistProfileId: profileId, actorRef },
    storage,
    client,
  );
  return asset.id;
}

describe("issuePreviewReadGrant / playback API — G3", { timeout: 60_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    resetMediaPlaybackRateLimit();
    installMediaStoragePortForTests(null);
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  it("issues grant for READY PREVIEW admin", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seed(client, "actor-a", "profile-a", "did:privy:g3-a");
    const storage = createMemoryMediaStorage();
    const mediaAssetId = await readyPreview(client, storage, "profile-a", "actor-a");
    const grant = await issuePreviewReadGrant({
      authorizedArtistProfileId: "profile-a",
      mediaAssetId,
      storage,
      client,
    });
    expect(grant.url).toContain("memory://read/");
    expect(grant.contentType).toBe("audio/mpeg");
    expect(Date.parse(grant.expiresAt)).toBeGreaterThan(Date.now());
  });

  it("denies MASTER, PENDING, FAILED, DELETED, missing, cross-profile uniformly", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seed(client, "actor-a", "profile-a", "did:privy:g3-a2");
    await seed(client, "actor-b", "profile-b", "did:privy:g3-b2");
    const storage = createMemoryMediaStorage();

    const previewId = await readyPreview(client, storage, "profile-a", "actor-a");

    const masterBytes = Buffer.from("master-bytes");
    const masterSha = createHash("sha256").update(masterBytes).digest("hex");
    const master = await createMediaUploadIntent(
      {
        artistProfileId: "profile-a",
        actorRef: "actor-a",
        mediaKind: "MASTER",
        contentType: "audio/wav",
        sizeBytes: masterBytes.length,
        sha256Hex: masterSha,
      },
      storage,
      client,
    );
    storage.put(master.grant.objectKey, masterBytes, "audio/wav");
    await completeMediaUpload(
      { mediaAssetId: master.asset.id, artistProfileId: "profile-a", actorRef: "actor-a" },
      storage,
      client,
    );

    const pending = await createMediaUploadIntent(
      {
        artistProfileId: "profile-a",
        actorRef: "actor-a",
        mediaKind: "PREVIEW",
        contentType: "audio/mpeg",
        sizeBytes: 4,
        sha256Hex: createHash("sha256").update("pend").digest("hex"),
      },
      storage,
      client,
    );

    const failedBytes = Buffer.from("fail-bytes");
    const failed = await createMediaUploadIntent(
      {
        artistProfileId: "profile-a",
        actorRef: "actor-a",
        mediaKind: "PREVIEW",
        contentType: "audio/mpeg",
        sizeBytes: failedBytes.length,
        sha256Hex: createHash("sha256").update("wrong").digest("hex"),
      },
      storage,
      client,
    );
    storage.put(failed.grant.objectKey, failedBytes, "audio/mpeg");
    await expect(
      completeMediaUpload(
        { mediaAssetId: failed.asset.id, artistProfileId: "profile-a", actorRef: "actor-a" },
        storage,
        client,
      ),
    ).rejects.toBeInstanceOf(MediaDomainError);

    await client.mediaAsset.update({
      where: { id: previewId },
      data: { uploadStatus: "DELETED", deletedAt: new Date() },
    });

    const denials = [
      master.asset.id,
      pending.asset.id,
      failed.asset.id,
      previewId,
      "does-not-exist",
    ];
    for (const id of denials) {
      await expect(
        issuePreviewReadGrant({
          authorizedArtistProfileId: "profile-a",
          mediaAssetId: id,
          storage,
          client,
        }),
      ).rejects.toMatchObject({ code: "MEDIA_NOT_FOUND", status: 404 });
    }

    const otherPreview = await readyPreview(client, storage, "profile-b", "actor-b");
    await expect(
      issuePreviewReadGrant({
        authorizedArtistProfileId: "profile-a",
        mediaAssetId: otherPreview,
        storage,
        client,
      }),
    ).rejects.toMatchObject({ code: "MEDIA_NOT_FOUND", status: 404 });
  });

  it("HTTP: unauthenticated / foreign admin / happy path / revoked", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
    const issuedA = await seed(client, "actor-a", "profile-a", "did:privy:g3-http-a");
    const issuedB = await seed(client, "actor-b", "profile-b", "did:privy:g3-http-b");
    const storage = createMemoryMediaStorage();
    installMediaStoragePortForTests(storage);
    const mediaAssetId = await readyPreview(client, storage, "profile-a", "actor-a");

    const unauth = await grantPost(
      new NextRequest("http://localhost:3000/api/media/playback/grant", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ artistProfileId: "profile-a", mediaAssetId }),
      }),
    );
    expect(unauth.status).toBe(401);

    const foreign = await grantPost(
      new NextRequest("http://localhost:3000/api/media/playback/grant", {
        method: "POST",
        headers: {
          authorization: `Bearer ${issuedB.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ artistProfileId: "profile-a", mediaAssetId }),
      }),
    );
    expect(foreign.status).toBeGreaterThanOrEqual(403);

    const ok = await grantPost(
      new NextRequest("http://localhost:3000/api/media/playback/grant", {
        method: "POST",
        headers: {
          authorization: `Bearer ${issuedA.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ artistProfileId: "profile-a", mediaAssetId }),
      }),
    );
    expect(ok.status).toBe(200);
    const okJson = (await ok.json()) as {
      ok?: boolean;
      url?: string;
      contentType?: string;
      expiresAt?: string;
      storageKey?: string;
    };
    expect(okJson.ok).toBe(true);
    expect(okJson.url).toContain("memory://read/");
    expect(okJson.contentType).toBe("audio/mpeg");
    expect(okJson.expiresAt).toBeTruthy();
    expect(okJson.storageKey).toBeUndefined();
    expect(ok.headers.get("cache-control")).toMatch(/no-store/i);

    await client.actorSession.updateMany({
      where: { actorRef: "actor-a", revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const revoked = await grantPost(
      new NextRequest("http://localhost:3000/api/media/playback/grant", {
        method: "POST",
        headers: {
          authorization: `Bearer ${issuedA.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ artistProfileId: "profile-a", mediaAssetId }),
      }),
    );
    expect(revoked.status).toBe(401);
  });

  it("rate limit trips without excessive grants", () => {
    resetMediaPlaybackRateLimit();
    for (let i = 0; i < 30; i++) {
      expect(() => assertMediaPlaybackRateLimit("actor-rate")).not.toThrow();
    }
    expect(() => assertMediaPlaybackRateLimit("actor-rate")).toThrow("RATE_LIMITED");
  });
});
