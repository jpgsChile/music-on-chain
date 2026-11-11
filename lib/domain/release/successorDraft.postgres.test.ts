import { afterEach, describe, expect, it } from "vitest";
import { Prisma, type PrismaClient } from "@prisma/client";
import { assessUsdcDepositPolicy } from "@/lib/auth/usdcDepositPolicy";
import {
  createSuccessorDraft,
  DraftServiceError,
} from "@/lib/domain/release/draftService";
import { publishRelease, PublishServiceError } from "@/lib/domain/release/publishService";
import { evaluateSepoliaActivation } from "@/lib/domain/payments/sepolia/activationGate";
import { closeIsolatedPrisma, openIsolatedPrisma, reopenPrisma } from "@/lib/persistence/testDatabase";

async function seedProfile(client: PrismaClient, actorRef: string, profileId: string) {
  await client.actor.create({ data: { actorRef } });
  await client.artistProfile.create({
    data: { id: profileId, actorRef, artisticName: profileId },
  });
}

async function seedAsset(
  client: PrismaClient,
  opts: { id: string; profileId: string; actorRef: string; kind: string; status?: string }
) {
  await client.mediaAsset.create({
    data: {
      id: opts.id,
      artistProfileId: opts.profileId,
      createdByActorRef: opts.actorRef,
      storageKey: `profiles/${opts.profileId}/${opts.kind}/${opts.id}`,
      mediaKind: opts.kind,
      contentType: "audio/wav",
      sizeBytes: 4n,
      declaredSha256: "b".repeat(64),
      verifiedSha256: opts.status === "PENDING" ? null : "b".repeat(64),
      uploadStatus: opts.status ?? "READY",
      updatedAt: new Date(),
    },
  });
}

describe("G4-B8 successor drafts", { timeout: 60_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  async function publishedOrigin() {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    await seedProfile(client, "moc:actor:owner", "profile-owner");
    await seedProfile(client, "moc:actor:stranger", "profile-other");
    await seedAsset(client, {
      id: "master-1",
      profileId: "profile-owner",
      actorRef: "moc:actor:owner",
      kind: "MASTER",
    });
    await seedAsset(client, {
      id: "preview-1",
      profileId: "profile-owner",
      actorRef: "moc:actor:owner",
      kind: "PREVIEW",
    });
    await seedAsset(client, {
      id: "foreign-master",
      profileId: "profile-other",
      actorRef: "moc:actor:stranger",
      kind: "MASTER",
    });
    const work = await client.musicalWork.create({
      data: { actorRef: "moc:actor:owner", title: "Obra" },
    });
    const origin = await client.musicRelease.create({
      data: {
        workId: work.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
        title: "Obra publicada",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        status: "PUBLISHED",
        publishedAt: new Date("2026-11-01T00:00:00.000Z"),
        version: 1,
        soloCreator: true,
        pricingModels: '["download"]',
        priceUsdc: 3,
        tokenId: null,
        tracks: {
          create: [
            {
              title: "Tema",
              position: 0,
              masterMediaAssetId: "master-1",
              previewMediaAssetId: "preview-1",
            },
            {
              title: "Ajeno",
              position: 1,
              masterMediaAssetId: "foreign-master",
            },
          ],
        },
        participations: {
          create: {
            displayName: "Owner",
            actorRef: "moc:actor:owner",
            role: "composer",
            revenueSharePercent: 100,
            revenueShareBps: 10_000,
          },
        },
      },
      include: { participations: true, tracks: true },
    });
    await client.participationConsentRecord.create({
      data: {
        participationId: origin.participations[0]!.id,
        releaseId: origin.id,
        releaseVersion: origin.version,
        actorRef: "moc:actor:owner",
        payloadHash: "c".repeat(64),
        consentVersion: "2",
        consentPurpose: "ECONOMIC_PARTICIPATION",
        statementId: "moc.g4.economic_participation.owner_self.v1",
        source: "OWNER_SELF",
        acceptedAt: new Date(),
      },
    });
    return origin;
  }

  it("creates a DRAFT successor, keeps the origin immutable, and drops prior consent", async () => {
    const origin = await publishedOrigin();
    const before = {
      title: origin.title,
      status: origin.status,
      version: origin.version,
      publishedAt: origin.publishedAt,
    };
    const created = await createSuccessorDraft(
      {
        originReleaseId: origin.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
        draftIdempotencyKey: "succ-1",
      },
      client!
    );
    expect(created.idempotent).toBe(false);
    expect(created.release.status).toBe("DRAFT");
    expect(created.release.version).toBe(2);
    expect(created.release.supersedesReleaseId).toBe(origin.id);
    expect(created.release.publishedAt).toBeNull();
    expect(created.release.tokenId).toBeNull();
    expect(created.release.workId).toBe(origin.workId);
    expect(created.release.tracks.find((t) => t.position === 0)?.masterMediaAssetId).toBe("master-1");
    expect(created.release.tracks.find((t) => t.position === 1)?.masterMediaAssetId).toBeNull();
    expect(created.release.participations[0]?.revenueShareBps).toBe(10_000);

    const again = await createSuccessorDraft(
      {
        originReleaseId: origin.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
        draftIdempotencyKey: "succ-1",
      },
      client!
    );
    expect(again.idempotent).toBe(true);
    expect(again.release.id).toBe(created.release.id);
    expect(await client!.musicRelease.count({ where: { supersedesReleaseId: origin.id } })).toBe(1);

    const storedOrigin = await client!.musicRelease.findUniqueOrThrow({ where: { id: origin.id } });
    expect(storedOrigin.title).toBe(before.title);
    expect(storedOrigin.status).toBe(before.status);
    expect(storedOrigin.version).toBe(before.version);
    expect(storedOrigin.publishedAt?.toISOString()).toBe(before.publishedAt?.toISOString());

    const consent = await client!.participationConsentRecord.count({
      where: { releaseId: created.release.id },
    });
    expect(consent).toBe(0);
    expect(await client!.participationConsentRecord.count({ where: { releaseId: origin.id } })).toBe(1);
    try {
      await publishRelease(
        {
          releaseId: created.release.id,
          actorRef: "moc:actor:owner",
          artistProfileId: "profile-owner",
          publishIdempotencyKey: "do-not-publish",
        },
        client!
      );
      throw new Error("PUBLISH_SHOULD_FAIL");
    } catch (error) {
      expect(error).toBeInstanceOf(PublishServiceError);
      expect((error as PublishServiceError).code).toBe("POLICY_DENIED");
      expect((error as PublishServiceError).denials?.some((d) => d.code === "CONSENT_ABSENT")).toBe(true);
      expect((error as PublishServiceError).denials?.some((d) => d.code === "SPLITS_BPS_NOT_10000")).toBe(
        false
      );
    }
    expect(await client!.pilotCheckoutOrder.count()).toBe(0);
    expect(assessUsdcDepositPolicy(84532).depositsEnabled).toBe(false);
    expect(evaluateSepoliaActivation({ MOC_BASE_SEPOLIA_CHECKOUT_ENABLED: "true" }).accessGranted).toBe(
      false
    );
  });

  it("rejects a DRAFT origin, a foreign profile, and an ambiguous historical row", async () => {
    const origin = await publishedOrigin();
    const draft = await client!.musicRelease.create({
      data: {
        workId: origin.workId,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
        title: "Borrador",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        status: "DRAFT",
        version: 1,
      },
    });
    await expect(
      createSuccessorDraft(
        {
          originReleaseId: draft.id,
          actorRef: "moc:actor:owner",
          artistProfileId: "profile-owner",
          draftIdempotencyKey: "from-draft",
        },
        client!
      )
    ).rejects.toMatchObject({ code: "ORIGIN_NOT_PUBLISHED" });

    await expect(
      createSuccessorDraft(
        {
          originReleaseId: origin.id,
          actorRef: "moc:actor:stranger",
          artistProfileId: "profile-other",
          draftIdempotencyKey: "foreign",
        },
        client!
      )
    ).rejects.toMatchObject({ code: "NOT_AUTHORIZED" });

    await client!.actor.create({ data: { actorRef: "moc:actor:orphan" } });
    const historical = await client!.musicRelease.create({
      data: {
        workId: origin.workId,
        actorRef: "moc:actor:orphan",
        artistProfileId: null,
        title: "Histórico",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        status: "PUBLISHED",
        publishedAt: new Date(),
        version: 1,
      },
    });
    await expect(
      createSuccessorDraft(
        {
          originReleaseId: historical.id,
          actorRef: "moc:actor:orphan",
          artistProfileId: "profile-owner",
          draftIdempotencyKey: "ambiguous",
        },
        client!
      )
    ).rejects.toMatchObject({ code: "AMBIGUOUS_OWNERSHIP" });

    const unambiguous = await client!.musicRelease.create({
      data: {
        workId: origin.workId,
        actorRef: "moc:actor:owner",
        artistProfileId: null,
        title: "Histórico claro",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        status: "PUBLISHED",
        publishedAt: new Date(),
        version: 4,
      },
    });
    const linked = await createSuccessorDraft(
      {
        originReleaseId: unambiguous.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
        draftIdempotencyKey: "historical-ok",
      },
      client!
    );
    expect(linked.release.version).toBe(5);
    expect(linked.release.artistProfileId).toBe("profile-owner");
    const untouched = await client!.musicRelease.findUniqueOrThrow({ where: { id: unambiguous.id } });
    expect(untouched.artistProfileId).toBeNull();
    expect(untouched.version).toBe(4);
  });

  it("serializes two concurrent successor creates into one child", async () => {
    const origin = await publishedOrigin();
    const other = await reopenPrisma(file!);
    const input = {
      originReleaseId: origin.id,
      actorRef: "moc:actor:owner",
      artistProfileId: "profile-owner",
    };
    const results = await Promise.all([
      createSuccessorDraft({ ...input, draftIdempotencyKey: "race-a" }, client!).then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, error })
      ),
      createSuccessorDraft({ ...input, draftIdempotencyKey: "race-b" }, other).then(
        (value) => ({ ok: true as const, value }),
        (error: unknown) => ({ ok: false as const, error })
      ),
    ]);
    await other.$disconnect();
    const wins = results.filter((row) => row.ok);
    const denied = results.filter((row) => !row.ok);
    expect(wins).toHaveLength(1);
    expect(denied).toHaveLength(1);
    expect((denied[0] as { error: DraftServiceError }).error).toMatchObject({ code: "SUCCESSOR_EXISTS" });
    expect(await client!.musicRelease.count({ where: { supersedesReleaseId: origin.id } })).toBe(1);
    const child = await client!.musicRelease.findFirstOrThrow({ where: { supersedesReleaseId: origin.id } });
    expect(child.version).toBe(origin.version + 1);
    expect(child.status).toBe("DRAFT");
    const deniedError = (denied[0] as { error: DraftServiceError }).error;
    expect(deniedError).toBeInstanceOf(DraftServiceError);
    expect(deniedError.message).toBe("SUCCESSOR_EXISTS");
    expect(deniedError.message.toLowerCase()).not.toContain("duplicate");
    expect(deniedError.message.toLowerCase()).not.toContain("select");
  });

  it("enforces one direct successor in the database and allows a linear chain", async () => {
    const origin = await publishedOrigin();
    const workId = origin.workId;
    const bare = await client!.musicRelease.create({
      data: {
        workId,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
        title: "Sin sucesor",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        status: "PUBLISHED",
        version: 1,
      },
    });
    expect(bare.supersedesReleaseId).toBeNull();

    const first = await createSuccessorDraft(
      {
        originReleaseId: origin.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
        draftIdempotencyKey: "only-child",
      },
      client!
    );
    const replay = await createSuccessorDraft(
      {
        originReleaseId: origin.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
        draftIdempotencyKey: "only-child",
      },
      client!
    );
    expect(replay.idempotent).toBe(true);
    expect(replay.release.id).toBe(first.release.id);

    await expect(
      client!.musicRelease.create({
        data: {
          workId,
          actorRef: "moc:actor:owner",
          artistProfileId: "profile-owner",
          title: "Segundo hijo",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "indie",
          status: "DRAFT",
          version: 9,
          supersedesReleaseId: origin.id,
          draftIdempotencyKey: "raw-second",
        },
      })
    ).rejects.toMatchObject({ code: "P2002" });

    await expect(
      createSuccessorDraft(
        {
          originReleaseId: origin.id,
          actorRef: "moc:actor:owner",
          artistProfileId: "profile-owner",
          draftIdempotencyKey: "service-second",
        },
        client!
      )
    ).rejects.toMatchObject({ code: "SUCCESSOR_EXISTS", message: "SUCCESSOR_EXISTS" });

    const nulls = await client!.musicRelease.createMany({
      data: [
        {
          workId,
          actorRef: "moc:actor:owner",
          artistProfileId: "profile-owner",
          title: "Nulo A",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "indie",
          status: "DRAFT",
        },
        {
          workId,
          actorRef: "moc:actor:owner",
          artistProfileId: "profile-owner",
          title: "Nulo B",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "indie",
          status: "DRAFT",
        },
      ],
    });
    expect(nulls.count).toBe(2);

    await client!.musicRelease.update({
      where: { id: first.release.id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
    const grandchild = await createSuccessorDraft(
      {
        originReleaseId: first.release.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
        draftIdempotencyKey: "grandchild",
      },
      client!
    );
    expect(grandchild.release.supersedesReleaseId).toBe(first.release.id);
    expect(grandchild.release.version).toBe(first.release.version + 1);

    await expect(
      client!.musicRelease.create({
        data: {
          workId,
          actorRef: "moc:actor:owner",
          artistProfileId: "profile-owner",
          title: "Salto",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "indie",
          status: "DRAFT",
          version: 8,
          supersedesReleaseId: origin.id,
          draftIdempotencyKey: "skip-to-origin",
        },
      })
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);

    const storedOrigin = await client!.musicRelease.findUniqueOrThrow({ where: { id: origin.id } });
    expect(storedOrigin.status).toBe("PUBLISHED");
    expect(storedOrigin.version).toBe(1);
    expect(await client!.pilotCheckoutOrder.count()).toBe(0);
    expect(await client!.participationConsentRecord.count({ where: { releaseId: grandchild.release.id } })).toBe(0);
  });
});
