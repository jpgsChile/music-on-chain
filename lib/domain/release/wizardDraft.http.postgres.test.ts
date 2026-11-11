/**
 * B4: wizard-shaped DRAFT persistence via HTTP (synthetic files → MediaAsset ids).
 * Does not mint; does not publish; publish remains fail-closed.
 */
import { createHash } from "node:crypto";
import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { issueActorSession } from "@/lib/auth/actorSession";
import { installPrismaClient } from "@/lib/db";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { POST as createRelease } from "@/app/api/releases/route";
import { PATCH as patchRelease, GET as getRelease } from "@/app/api/releases/[id]/route";
import { POST as publishReleaseRoute } from "@/app/api/releases/[id]/publish/route";
import { createMemoryMediaStorage } from "@/lib/domain/media/memoryMediaStorage";
import {
  completeMediaUpload,
  createMediaUploadIntent,
} from "@/lib/domain/media/uploadService";

async function seed(client: PrismaClient) {
  await client.actor.create({ data: { actorRef: "moc:actor:wiz" } });
  await client.artistProfile.create({
    data: { id: "profile-wiz", actorRef: "moc:actor:wiz", artisticName: "Wiz" },
  });
  await client.identityBinding.create({
    data: {
      issuer: "privy",
      subject: "did:privy:wiz",
      actorRef: "moc:actor:wiz",
      status: "VIGENTE",
    },
  });
  return issueActorSession(
    { actorRef: "moc:actor:wiz", issuer: "privy", subject: "did:privy:wiz" },
    client
  );
}

async function readyAsset(
  client: PrismaClient,
  storage: ReturnType<typeof createMemoryMediaStorage>,
  kind: "COVER" | "MASTER" | "PREVIEW",
  bytes: Buffer
) {
  const sha = createHash("sha256").update(bytes).digest("hex");
  const { asset, grant } = await createMediaUploadIntent(
    {
      artistProfileId: "profile-wiz",
      actorRef: "moc:actor:wiz",
      mediaKind: kind,
      contentType: kind === "COVER" ? "image/png" : "audio/wav",
      sizeBytes: bytes.length,
      sha256Hex: sha,
      idempotencyKey: `wiz-${kind}-${sha.slice(0, 8)}`,
    },
    storage,
    client
  );
  storage.put(grant.objectKey, bytes, kind === "COVER" ? "image/png" : "audio/wav");
  const ready = await completeMediaUpload(
    {
      mediaAssetId: asset.id,
      artistProfileId: "profile-wiz",
      actorRef: "moc:actor:wiz",
    },
    storage,
    client
  );
  expect(ready.uploadStatus).toBe("READY");
  return ready.id;
}

describe("B4 wizard DRAFT HTTP integration", { timeout: 60_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  it("creates incomplete DRAFT with COVER+MASTER, patches PREVIEW, no mint/publish", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
    const issued = await seed(client);
    const storage = createMemoryMediaStorage();

    const coverId = await readyAsset(client, storage, "COVER", Buffer.from("cover-png"));
    const masterId = await readyAsset(client, storage, "MASTER", Buffer.from("master-wav"));

    const create = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: {
          authorization: `Bearer ${issued.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          artistProfileId: "profile-wiz",
          draftIdempotencyKey: "wiz-draft-1",
          title: "Wizard Song",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "indie",
          soloCreator: true,
          primaryDisplayName: "Wiz",
          coverMediaAssetId: coverId,
          tracks: [
            {
              title: "T1",
              masterMediaAssetId: masterId,
              previewMediaAssetId: null,
            },
          ],
        }),
      })
    );
    expect(create.status).toBe(200);
    const created = await create.json();
    expect(created.value.status).toBe("DRAFT");
    expect(created.value.publishedAt).toBeNull();
    expect(created.value.coverMediaAssetId).toBe(coverId);
    expect(created.value.tracks[0].masterMediaAssetId).toBe(masterId);
    expect(created.value.tracks[0].previewMediaAssetId).toBeNull();
    expect(JSON.stringify(created)).not.toMatch(/storageKey|"mint"/);
    expect(created.value.tokenId).toBeNull();
    expect(created.value.publishedAt).toBeNull();

    const previewId = await readyAsset(client, storage, "PREVIEW", Buffer.from("preview-wav"));
    const patched = await patchRelease(
      new NextRequest(`http://localhost/api/releases/${created.value.id}`, {
        method: "PATCH",
        headers: {
          authorization: `Bearer ${issued.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          artistProfileId: "profile-wiz",
          tracks: [
            {
              title: "T1",
              masterMediaAssetId: masterId,
              previewMediaAssetId: previewId,
            },
          ],
        }),
      }),
      { params: Promise.resolve({ id: created.value.id }) }
    );
    expect(patched.status).toBe(200);
    const patchedJson = await patched.json();
    expect(patchedJson.value.tracks[0].previewMediaAssetId).toBe(previewId);

    const got = await getRelease(
      new NextRequest(
        `http://localhost/api/releases/${created.value.id}?artistProfileId=profile-wiz`,
        { headers: { authorization: `Bearer ${issued.token}` } }
      ),
      { params: Promise.resolve({ id: created.value.id }) }
    );
    expect(got.status).toBe(200);

    const pub = await publishReleaseRoute(
      new NextRequest(`http://localhost/api/releases/${created.value.id}/publish`, {
        method: "POST",
        headers: {
          authorization: `Bearer ${issued.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({ artistProfileId: "profile-wiz" }),
      }),
      { params: Promise.resolve({ id: created.value.id }) }
    );
    expect(pub.status).toBe(403);

    // Idempotent create
    const again = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: {
          authorization: `Bearer ${issued.token}`,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          artistProfileId: "profile-wiz",
          draftIdempotencyKey: "wiz-draft-1",
          title: "Wizard Song",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "indie",
          soloCreator: true,
          tracks: [{ title: "T1", masterMediaAssetId: masterId }],
        }),
      })
    );
    const againJson = await again.json();
    expect(againJson.value.id).toBe(created.value.id);
    expect(againJson.idempotent).toBe(true);
  });
});
