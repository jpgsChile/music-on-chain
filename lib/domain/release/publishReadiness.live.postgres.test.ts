/**
 * G4-B6 live PostgreSQL checks. Skipped unless MOC_B6_LIVE_PG=1.
 * Uses DATABASE_URL (local DEV). Synthetic rows are deleted in finally.
 * Does not enable HTTP publish.
 */
import { afterAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPrismaClient } from "@/lib/db";
import { OWNER_SELF_CONSENT_STATEMENT_ID } from "@/lib/domain/sovereignty/consent";
import { assessUsdcDepositPolicy } from "@/lib/auth/usdcDepositPolicy";
import { evaluateSepoliaActivation } from "@/lib/domain/payments/sepolia/activationGate";
import { HTTP_PUBLISH_DEV_ACTIVATION, isHttpPublishEndpointEnabled } from "./publishActivation";
import { acceptParticipationConsent } from "./consentService";
import { createDraftRelease } from "./draftService";
import { publishRelease } from "./publishService";

const LIVE = process.env.MOC_B6_LIVE_PG === "1";
const describeLive = LIVE ? describe : describe.skip;

describeLive("G4-B6 live PostgreSQL publish readiness", { timeout: 60_000 }, () => {
  let prisma: PrismaClient;
  let left: PrismaClient | undefined;
  let right: PrismaClient | undefined;
  const stamp = `${Date.now()}`;
  const actor = `moc:actor:b6-${stamp}`;
  const profile = `profile-b6-${stamp}`;
  const masterId = `b6-master-${stamp}`;
  const previewId = `b6-preview-${stamp}`;
  const createdReleaseIds: string[] = [];

  afterAll(async () => {
    if (!LIVE || !prisma) return;
    if (createdReleaseIds.length) {
      await prisma.musicRelease.deleteMany({ where: { id: { in: createdReleaseIds } } });
    }
    await prisma.mediaAsset.deleteMany({ where: { artistProfileId: profile } });
    await prisma.musicalWork.deleteMany({ where: { actorRef: actor } });
    await prisma.artistProfile.deleteMany({ where: { id: profile } });
    await prisma.actor.deleteMany({ where: { actorRef: actor } });
    await left?.$disconnect();
    await right?.$disconnect();
    await prisma.$disconnect();
  });

  it("persists consent and serializes concurrent publish on real Postgres", async () => {
    prisma = createPrismaClient();
    await prisma.actor.create({ data: { actorRef: actor } });
    await prisma.artistProfile.create({
      data: { id: profile, actorRef: actor, artisticName: "B6 Live" },
    });
    await prisma.mediaAsset.create({
      data: {
        id: masterId,
        artistProfileId: profile,
        createdByActorRef: actor,
        storageKey: `profiles/${profile}/MASTER/${masterId}`,
        mediaKind: "MASTER",
        contentType: "audio/wav",
        sizeBytes: 8n,
        declaredSha256: "a".repeat(64),
        verifiedSha256: "a".repeat(64),
        uploadStatus: "READY",
        updatedAt: new Date(),
      },
    });
    await prisma.mediaAsset.create({
      data: {
        id: previewId,
        artistProfileId: profile,
        createdByActorRef: actor,
        storageKey: `profiles/${profile}/PREVIEW/${previewId}`,
        mediaKind: "PREVIEW",
        contentType: "audio/wav",
        sizeBytes: 8n,
        declaredSha256: "b".repeat(64),
        verifiedSha256: "b".repeat(64),
        uploadStatus: "READY",
        updatedAt: new Date(),
      },
    });

    const { release } = await createDraftRelease(
      {
        actorRef: actor,
        artistProfileId: profile,
        draftIdempotencyKey: `b6-live-${stamp}`,
        title: "B6 Live",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        tracks: [
          {
            title: "T",
            masterMediaAssetId: masterId,
            previewMediaAssetId: previewId,
          },
        ],
        participations: [
          {
            displayName: "Owner",
            actorRef: actor,
            role: "composer",
            revenueSharePercent: 100,
            revenueShareBps: 10_000,
          },
        ],
      },
      prisma
    );
    createdReleaseIds.push(release.id);

    const part = await prisma.participation.findFirstOrThrow({ where: { releaseId: release.id } });
    const consent = await acceptParticipationConsent(
      {
        participationId: part.id,
        actorRef: actor,
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      prisma
    );
    const stored = await prisma.participationConsentRecord.findUniqueOrThrow({
      where: { id: consent.consent.id },
    });
    expect(stored.revokedAt).toBeNull();
    expect(stored.payloadHash).toHaveLength(64);

    left = createPrismaClient();
    right = createPrismaClient();
    const [a, b] = await Promise.allSettled([
      publishRelease(
        {
          releaseId: release.id,
          actorRef: actor,
          artistProfileId: profile,
          publishIdempotencyKey: "b6-pub-1",
        },
        left
      ),
      publishRelease(
        {
          releaseId: release.id,
          actorRef: actor,
          artistProfileId: profile,
          publishIdempotencyKey: "b6-pub-1",
        },
        right
      ),
    ]);

    const oks = [a, b].filter((r) => r.status === "fulfilled");
    expect(oks.length).toBeGreaterThanOrEqual(1);
    const fresh = await prisma.musicRelease.findUniqueOrThrow({ where: { id: release.id } });
    expect(fresh.status).toBe("PUBLISHED");
    expect(fresh.publishedAt).not.toBeNull();

    const replay = await publishRelease(
      {
        releaseId: release.id,
        actorRef: actor,
        artistProfileId: profile,
        publishIdempotencyKey: "b6-pub-1",
      },
      prisma
    );
    expect(replay.idempotent).toBe(true);

    const patch = await prisma.musicRelease.updateMany({
      where: { id: release.id, status: "DRAFT" },
      data: { title: "mutated" },
    });
    expect(patch.count).toBe(0);
    const untouched = await prisma.musicRelease.findUniqueOrThrow({ where: { id: release.id } });
    expect(untouched.title).toBe("B6 Live");
    expect(JSON.stringify(untouched)).not.toMatch(/storageKey/);

    expect(isHttpPublishEndpointEnabled()).toBe(false);
    expect(HTTP_PUBLISH_DEV_ACTIVATION).toBe(false);
    expect(assessUsdcDepositPolicy(84532).depositsEnabled).toBe(false);
    expect(evaluateSepoliaActivation({ MOC_BASE_SEPOLIA_CHECKOUT_ENABLED: "true" }).checkoutStatus).toBe(
      "BLOCKED"
    );
    expect(evaluateSepoliaActivation({}).accessGranted).toBe(false);
  });
});
