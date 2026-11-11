import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { OWNER_SELF_CONSENT_STATEMENT_ID } from "@/lib/domain/sovereignty/consent";
import { acceptParticipationConsent } from "./consentService";
import { createDraftRelease } from "./draftService";
import { publishRelease, PublishServiceError } from "./publishService";

async function seedProfile(client: PrismaClient, actorRef: string, profileId: string) {
  await client.actor.create({ data: { actorRef } });
  await client.artistProfile.create({
    data: { id: profileId, actorRef, artisticName: "Band" },
  });
}

async function seedReadyPair(client: PrismaClient, profileId: string, actorRef: string) {
  await client.mediaAsset.create({
    data: {
      id: "master-1",
      artistProfileId: profileId,
      createdByActorRef: actorRef,
      storageKey: `profiles/${profileId}/MASTER/master-1`,
      mediaKind: "MASTER",
      contentType: "audio/wav",
      sizeBytes: 16n,
      declaredSha256: "a".repeat(64),
      verifiedSha256: "a".repeat(64),
      uploadStatus: "READY",
      updatedAt: new Date(),
    },
  });
  await client.mediaAsset.create({
    data: {
      id: "preview-1",
      artistProfileId: profileId,
      createdByActorRef: actorRef,
      storageKey: `profiles/${profileId}/PREVIEW/preview-1`,
      mediaKind: "PREVIEW",
      contentType: "audio/wav",
      sizeBytes: 8n,
      declaredSha256: "b".repeat(64),
      verifiedSha256: "b".repeat(64),
      uploadStatus: "READY",
      updatedAt: new Date(),
    },
  });
}

async function makeReadyDraft(client: PrismaClient) {
  await seedProfile(client, "moc:actor:a", "profile-a");
  await seedReadyPair(client, "profile-a", "moc:actor:a");
  const { release } = await createDraftRelease(
    {
      actorRef: "moc:actor:a",
      artistProfileId: "profile-a",
      draftIdempotencyKey: "pub-draft-1",
      title: "Ready",
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "indie",
      tracks: [
        {
          title: "T1",
          masterMediaAssetId: "master-1",
          previewMediaAssetId: "preview-1",
        },
      ],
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
  return release;
}

async function ownerSelfConsent(client: PrismaClient, releaseId: string) {
  const part = await client.participation.findFirstOrThrow({ where: { releaseId } });
  await acceptParticipationConsent(
    {
      participationId: part.id,
      actorRef: "moc:actor:a",
      statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
    },
    client
  );
}

describe("publishService — foundation + B5 consent", { timeout: 90_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  it("17. denies publish without durable owner consent", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const release = await makeReadyDraft(client);
    await expect(
      publishRelease(
        {
          releaseId: release.id,
          actorRef: "moc:actor:a",
          artistProfileId: "profile-a",
        },
        client
      )
    ).rejects.toMatchObject({ code: "POLICY_DENIED" } satisfies Partial<PublishServiceError>);
  });

  it("publishes DRAFT transactionally with consent; idempotent replay; denies other profile", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const release = await makeReadyDraft(client);
    await ownerSelfConsent(client, release.id);

    const first = await publishRelease(
      {
        releaseId: release.id,
        actorRef: "moc:actor:a",
        artistProfileId: "profile-a",
        publishIdempotencyKey: "pub-1",
      },
      client
    );
    expect(first.idempotent).toBe(false);
    expect(first.release.status).toBe("PUBLISHED");
    expect(first.publishedAt).toBeInstanceOf(Date);
    expect(JSON.stringify(first)).not.toMatch(/storageKey|profiles\//);

    const again = await publishRelease(
      {
        releaseId: release.id,
        actorRef: "moc:actor:a",
        artistProfileId: "profile-a",
        publishIdempotencyKey: "pub-1",
      },
      client
    );
    expect(again.idempotent).toBe(true);

    await seedProfile(client, "moc:actor:x", "profile-x");
    await expect(
      publishRelease(
        {
          releaseId: release.id,
          actorRef: "moc:actor:x",
          artistProfileId: "profile-x",
        },
        client
      )
    ).rejects.toMatchObject({ code: "NOT_AUTHORIZED" });
  });

  it("denies publish when MASTER missing (policy revalidation)", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedProfile(client, "moc:actor:a", "profile-a");
    const { release } = await createDraftRelease(
      {
        actorRef: "moc:actor:a",
        artistProfileId: "profile-a",
        draftIdempotencyKey: "no-master",
        title: "Incomplete",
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
            revenueShareBps: 10_000,
          },
        ],
      },
      client
    );
    await ownerSelfConsent(client, release.id);

    await expect(
      publishRelease(
        {
          releaseId: release.id,
          actorRef: "moc:actor:a",
          artistProfileId: "profile-a",
        },
        client
      )
    ).rejects.toMatchObject({ code: "POLICY_DENIED" });
  });

  it("15. historical PUBLISHED without profile stays intact and is not re-gated as draft", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await client.actor.create({ data: { actorRef: "moc:actor:legacy" } });
    const work = await client.musicalWork.create({
      data: { actorRef: "moc:actor:legacy", title: "Legacy Work" },
    });
    const legacy = await client.musicRelease.create({
      data: {
        workId: work.id,
        actorRef: "moc:actor:legacy",
        artistProfileId: null,
        title: "Legacy Song",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "folk",
        status: "PUBLISHED",
        publishedAt: new Date("2026-01-01T00:00:00.000Z"),
        tracks: { create: [{ title: "Old", position: 0 }] },
        participations: {
          create: [
            {
              displayName: "Legacy",
              actorRef: "moc:actor:legacy",
              role: "composer",
              revenueSharePercent: 100,
            },
          ],
        },
      },
    });

    expect(legacy.status).toBe("PUBLISHED");
    expect(legacy.artistProfileId).toBeNull();

    await seedProfile(client, "moc:actor:a", "profile-a");
    await expect(
      publishRelease(
        {
          releaseId: legacy.id,
          actorRef: "moc:actor:a",
          artistProfileId: "profile-a",
        },
        client
      )
    ).rejects.toMatchObject({ code: "NOT_AUTHORIZED" });

    const untouched = await client.musicRelease.findUniqueOrThrow({ where: { id: legacy.id } });
    expect(untouched.status).toBe("PUBLISHED");
    expect(untouched.artistProfileId).toBeNull();
    expect(untouched.title).toBe("Legacy Song");
  });
});
