import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import {
  createDraftRelease,
  DraftServiceError,
  getDraftRelease,
  updateDraftRelease,
} from "./draftService";

async function seedProfile(client: PrismaClient, actorRef: string, profileId: string) {
  await client.actor.create({ data: { actorRef } });
  await client.artistProfile.create({
    data: { id: profileId, actorRef, artisticName: "Band" },
  });
}

async function seedAsset(
  client: PrismaClient,
  opts: { id: string; profileId: string; actorRef: string; kind: string }
) {
  return client.mediaAsset.create({
    data: {
      id: opts.id,
      artistProfileId: opts.profileId,
      createdByActorRef: opts.actorRef,
      storageKey: `profiles/${opts.profileId}/${opts.kind}/${opts.id}`,
      mediaKind: opts.kind,
      contentType: opts.kind === "COVER" ? "image/png" : "audio/wav",
      sizeBytes: 8n,
      declaredSha256: "a".repeat(64),
      verifiedSha256: "a".repeat(64),
      uploadStatus: "READY",
      updatedAt: new Date(),
    },
  });
}

describe("draftService — foundation", { timeout: 30_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  it("creates DRAFT with idempotent replay and rejects foreign media", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedProfile(client, "moc:actor:a", "profile-a");
    await seedProfile(client, "moc:actor:b", "profile-b");
    await seedAsset(client, {
      id: "asset-master",
      profileId: "profile-a",
      actorRef: "moc:actor:a",
      kind: "MASTER",
    });
    await seedAsset(client, {
      id: "asset-foreign",
      profileId: "profile-b",
      actorRef: "moc:actor:b",
      kind: "MASTER",
    });

    const first = await createDraftRelease(
      {
        actorRef: "moc:actor:a",
        artistProfileId: "profile-a",
        draftIdempotencyKey: "draft-key-1",
        title: "Song",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        tracks: [{ title: "T1", masterMediaAssetId: "asset-master" }],
        participations: [
          {
            displayName: "A",
            actorRef: "moc:actor:a",
            role: "composer",
            revenueSharePercent: 100,
            revenueShareBps: 10_000,
          },
        ],
      },
      client
    );
    expect(first.idempotent).toBe(false);
    expect(first.release.status).toBe("DRAFT");

    const again = await createDraftRelease(
      {
        actorRef: "moc:actor:a",
        artistProfileId: "profile-a",
        draftIdempotencyKey: "draft-key-1",
        title: "Song",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        tracks: [{ title: "T1" }],
        participations: [
          {
            displayName: "A",
            actorRef: "moc:actor:a",
            role: "composer",
            revenueSharePercent: 100,
          },
        ],
      },
      client
    );
    expect(again.idempotent).toBe(true);
    expect(again.release.id).toBe(first.release.id);

    await expect(
      createDraftRelease(
        {
          actorRef: "moc:actor:a",
          artistProfileId: "profile-a",
          draftIdempotencyKey: "draft-key-2",
          title: "Bad",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "indie",
          tracks: [{ title: "T1", masterMediaAssetId: "asset-foreign" }],
          participations: [
            {
              displayName: "A",
              actorRef: "moc:actor:a",
              role: "composer",
              revenueSharePercent: 100,
            },
          ],
        },
        client
      )
    ).rejects.toMatchObject({ code: "MEDIA_CROSS_PROFILE" } satisfies Partial<DraftServiceError>);
  });

  it("updates DRAFT only; rejects PUBLISHED mutation", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedProfile(client, "moc:actor:a", "profile-a");

    const { release } = await createDraftRelease(
      {
        actorRef: "moc:actor:a",
        artistProfileId: "profile-a",
        draftIdempotencyKey: "u1",
        title: "Before",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "pop",
        tracks: [{ title: "T1" }],
        participations: [
          {
            displayName: "A",
            actorRef: "moc:actor:a",
            role: "composer",
            revenueSharePercent: 100,
          },
        ],
      },
      client
    );

    const updated = await updateDraftRelease(
      {
        releaseId: release.id,
        actorRef: "moc:actor:a",
        artistProfileId: "profile-a",
        title: "After",
      },
      client
    );
    expect(updated.title).toBe("After");

    await client.musicRelease.update({
      where: { id: release.id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });

    await expect(
      updateDraftRelease(
        {
          releaseId: release.id,
          actorRef: "moc:actor:a",
          artistProfileId: "profile-a",
          title: "Nope",
        },
        client
      )
    ).rejects.toMatchObject({ code: "NOT_DRAFT" });

    const got = await getDraftRelease(
      {
        releaseId: release.id,
        actorRef: "moc:actor:a",
        artistProfileId: "profile-a",
      },
      client
    );
    expect(got.status).toBe("PUBLISHED");
    expect(got.title).toBe("After");
  });
});
