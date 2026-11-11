import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { runG4B1Backfill } from "./backfillG4B1";

async function seedActorProfile(client: PrismaClient, actorRef: string, profileId: string) {
  await client.actor.create({ data: { actorRef } });
  await client.artistProfile.create({
    data: { id: profileId, actorRef, artisticName: "Band" },
  });
}

async function seedRelease(
  client: PrismaClient,
  opts: {
    id: string;
    actorRef: string;
    status?: string;
    percent?: number;
    artistProfileId?: string | null;
  }
) {
  const work = await client.musicalWork.create({
    data: { actorRef: opts.actorRef, title: "Work" },
  });
  return client.musicRelease.create({
    data: {
      id: opts.id,
      workId: work.id,
      actorRef: opts.actorRef,
      artistProfileId: opts.artistProfileId ?? undefined,
      title: "Song",
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "indie",
      status: opts.status,
      tracks: { create: [{ title: "T1", position: 0 }] },
      participations: {
        create: [
          {
            displayName: "A",
            actorRef: opts.actorRef,
            role: "composer",
            revenueSharePercent: opts.percent ?? 100,
          },
        ],
      },
    },
    include: { tracks: true, participations: true },
  });
}

describe("G4-B1 schema foundation", { timeout: 30_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  it("defaults new MusicRelease.status to DRAFT when omitted", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedActorProfile(client, "actor-d", "profile-d");

    const work = await client.musicalWork.create({
      data: { actorRef: "actor-d", title: "W" },
    });
    const release = await client.musicRelease.create({
      data: {
        workId: work.id,
        actorRef: "actor-d",
        title: "Drafty",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "pop",
      },
    });
    expect(release.status).toBe("DRAFT");
    expect(release.version).toBe(1);
    expect(release.artistProfileId).toBeNull();
  });

  it("preserves explicit PUBLISHED writes (legacy persist path)", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedActorProfile(client, "actor-p", "profile-p");
    const release = await seedRelease(client, {
      id: "rel-pub",
      actorRef: "actor-p",
      status: "PUBLISHED",
    });
    expect(release.status).toBe("PUBLISHED");
    const again = await client.musicRelease.findUniqueOrThrow({ where: { id: "rel-pub" } });
    expect(again.status).toBe("PUBLISHED");
  });

  it("enforces MediaAsset FKs and idempotency uniqueness", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedActorProfile(client, "actor-m", "profile-m");

    const asset = await client.mediaAsset.create({
      data: {
        artistProfileId: "profile-m",
        createdByActorRef: "actor-m",
        storageKey: "profiles/profile-m/MASTER/a",
        mediaKind: "MASTER",
        contentType: "audio/wav",
        sizeBytes: 12n,
        declaredSha256: "a".repeat(64),
        uploadStatus: "READY",
        verifiedSha256: "a".repeat(64),
        updatedAt: new Date(),
      },
    });

    const release = await seedRelease(client, { id: "rel-m", actorRef: "actor-m", status: "DRAFT" });
    const trackId = release.tracks[0].id;

    await client.musicTrack.update({
      where: { id: trackId },
      data: { masterMediaAssetId: asset.id, previewMediaAssetId: asset.id },
    });

    const track = await client.musicTrack.findUniqueOrThrow({ where: { id: trackId } });
    expect(track.masterMediaAssetId).toBe(asset.id);

    await client.musicRelease.update({
      where: { id: release.id },
      data: { draftIdempotencyKey: "draft-1", coverMediaAssetId: asset.id },
    });

    await expect(
      client.musicRelease.create({
        data: {
          workId: release.workId,
          actorRef: "actor-m",
          title: "Dup",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "pop",
          draftIdempotencyKey: "draft-1",
        },
      })
    ).rejects.toThrow();
  });

  it("backfills artistProfileId and exact bps only; leaves ambiguous untouched", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;

    await seedActorProfile(client, "actor-ok", "profile-ok");
    await client.actor.create({ data: { actorRef: "actor-orphan" } });

    await seedRelease(client, {
      id: "rel-ok",
      actorRef: "actor-ok",
      status: "PUBLISHED",
      percent: 100,
    });
    await seedRelease(client, {
      id: "rel-orphan",
      actorRef: "actor-orphan",
      status: "PUBLISHED",
      percent: 33.333,
    });

    // Dry-run: no writes
    const dry = await runG4B1Backfill(client, { dryRun: true });
    expect(dry.artistProfileLinked).toBe(1);
    expect(dry.artistProfileAmbiguousOrMissing).toBe(1);
    expect(dry.bpsFilled).toBe(1);
    expect(dry.bpsSkippedNonExact).toBe(1);
    expect(
      (await client.musicRelease.findUniqueOrThrow({ where: { id: "rel-ok" } })).artistProfileId
    ).toBeNull();

    const applied = await runG4B1Backfill(client, { dryRun: false });
    expect(applied.dryRun).toBe(false);
    expect(applied.artistProfileLinked).toBe(1);
    expect(applied.ambiguousReleaseIds).toContain("rel-orphan");

    const ok = await client.musicRelease.findUniqueOrThrow({ where: { id: "rel-ok" } });
    expect(ok.artistProfileId).toBe("profile-ok");
    expect(ok.status).toBe("PUBLISHED");

    const orphan = await client.musicRelease.findUniqueOrThrow({ where: { id: "rel-orphan" } });
    expect(orphan.artistProfileId).toBeNull();
    expect(orphan.status).toBe("PUBLISHED");

    const parts = await client.participation.findMany({ orderBy: { revenueSharePercent: "asc" } });
    const exact = parts.find((p) => p.revenueSharePercent === 100);
    const fuzzy = parts.find((p) => p.revenueSharePercent === 33.333);
    expect(exact?.revenueShareBps).toBe(10_000);
    expect(fuzzy?.revenueShareBps).toBeNull();
  });

  it("allows supersede link without mutating prior PUBLISHED content fields", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedActorProfile(client, "actor-v", "profile-v");
    const v1 = await seedRelease(client, { id: "rel-v1", actorRef: "actor-v", status: "PUBLISHED" });
    const workId = v1.workId;
    const v2 = await client.musicRelease.create({
      data: {
        workId,
        actorRef: "actor-v",
        title: "Song v2",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        status: "DRAFT",
        version: 2,
        supersedesReleaseId: v1.id,
      },
    });
    expect(v2.supersedesReleaseId).toBe(v1.id);
    const prior = await client.musicRelease.findUniqueOrThrow({ where: { id: v1.id } });
    expect(prior.status).toBe("PUBLISHED");
    expect(prior.title).toBe("Song");
    expect(prior.version).toBe(1);
  });
});
