/**
 * G4-B8A live uniqueness on PostgreSQL DEV. Skipped unless MOC_B8A_LIVE_PG=1.
 * Refuses any DATABASE_URL that is not 127.0.0.1:5434/moc_pilot_identity.
 * Deletes only the synthetic rows created by this file.
 */
import { afterAll, describe, expect, it } from "vitest";
import { Prisma } from "@prisma/client";
import type { PrismaClient } from "@prisma/client";
import { createPrismaClient } from "@/lib/db";
import { assessUsdcDepositPolicy } from "@/lib/auth/usdcDepositPolicy";
import { evaluateSepoliaActivation } from "@/lib/domain/payments/sepolia/activationGate";
import { HTTP_PUBLISH_DEV_ACTIVATION } from "./publishActivation";
import { createSuccessorDraft, DraftServiceError } from "./draftService";

const LIVE = process.env.MOC_B8A_LIVE_PG === "1";
const describeLive = LIVE ? describe : describe.skip;

function assertDevTarget() {
  const raw = process.env.DATABASE_URL;
  if (!raw) throw new Error("DATABASE_URL_MISSING");
  const url = new URL(raw);
  const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
  if (url.hostname !== "127.0.0.1" || url.port !== "5434" || database !== "moc_pilot_identity") {
    throw new Error("STOP_NOT_DEV");
  }
}

describeLive("G4-B8A live successor uniqueness", { timeout: 60_000 }, () => {
  let prisma: PrismaClient | undefined;
  const stamp = `b8a-${Date.now()}`;
  const actor = `moc:actor:${stamp}`;
  const profile = `profile-${stamp}`;
  const releaseIds: string[] = [];

  afterAll(async () => {
    if (!LIVE || !prisma) return;
    for (const id of releaseIds) {
      await prisma.participationConsentRecord.deleteMany({ where: { releaseId: id } });
      await prisma.musicRelease.delete({ where: { id } }).catch(() => undefined);
    }
    await prisma.musicalWork.deleteMany({ where: { actorRef: actor } });
    await prisma.artistProfile.deleteMany({ where: { id: profile } });
    await prisma.actor.deleteMany({ where: { actorRef: actor } });
    await prisma.$disconnect();
  });

  it("rejects a second direct successor on real PostgreSQL and keeps the chain linear", async () => {
    assertDevTarget();
    prisma = createPrismaClient();
    const index = await prisma.$queryRaw<Array<{ indexdef: string }>>`
      SELECT indexdef FROM pg_indexes
      WHERE indexname = 'MusicRelease_supersedesReleaseId_key'
    `;
    expect(index[0]?.indexdef.toLowerCase()).toContain("unique");

    await prisma.actor.create({ data: { actorRef: actor } });
    await prisma.artistProfile.create({
      data: { id: profile, actorRef: actor, artisticName: "B8A" },
    });
    const work = await prisma.musicalWork.create({
      data: { actorRef: actor, title: `Obra ${stamp}` },
    });
    const origin = await prisma.musicRelease.create({
      data: {
        workId: work.id,
        actorRef: actor,
        artistProfileId: profile,
        title: `Origen ${stamp}`,
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        status: "PUBLISHED",
        publishedAt: new Date(),
        version: 1,
        participations: {
          create: {
            displayName: "Owner",
            actorRef: actor,
            role: "composer",
            revenueSharePercent: 100,
            revenueShareBps: 10_000,
          },
        },
      },
      include: { participations: true },
    });
    releaseIds.push(origin.id);
    await prisma.participationConsentRecord.create({
      data: {
        participationId: origin.participations[0]!.id,
        releaseId: origin.id,
        releaseVersion: 1,
        actorRef: actor,
        payloadHash: "d".repeat(64),
        consentVersion: "2",
        consentPurpose: "ECONOMIC_PARTICIPATION",
        statementId: "moc.g4.economic_participation.owner_self.v1",
        source: "OWNER_SELF",
        acceptedAt: new Date(),
      },
    });

    const other = createPrismaClient();
    const raced = await Promise.all([
      createSuccessorDraft(
        {
          originReleaseId: origin.id,
          actorRef: actor,
          artistProfileId: profile,
          draftIdempotencyKey: `${stamp}-race-a`,
        },
        prisma
      ).then(
        (value) => ({ ok: true as const, id: value.release.id, key: `${stamp}-race-a` }),
        (error: unknown) => ({ ok: false as const, error })
      ),
      createSuccessorDraft(
        {
          originReleaseId: origin.id,
          actorRef: actor,
          artistProfileId: profile,
          draftIdempotencyKey: `${stamp}-race-b`,
        },
        other
      ).then(
        (value) => ({ ok: true as const, id: value.release.id, key: `${stamp}-race-b` }),
        (error: unknown) => ({ ok: false as const, error })
      ),
    ]);
    await other.$disconnect();
    const win = raced.find((row) => row.ok);
    expect(raced.filter((row) => row.ok)).toHaveLength(1);
    expect(raced.filter((row) => !row.ok)).toHaveLength(1);
    if (!win || !win.ok) throw new Error("RACE_LOST");
    releaseIds.unshift(win.id);
    const child = { release: { id: win.id, version: 2 } };
    const replay = await createSuccessorDraft(
      {
        originReleaseId: origin.id,
        actorRef: actor,
        artistProfileId: profile,
        draftIdempotencyKey: win.key,
      },
      prisma
    );
    expect(replay.idempotent).toBe(true);
    expect(replay.release.id).toBe(child.release.id);
    expect(await prisma.participationConsentRecord.count({ where: { releaseId: child.release.id } })).toBe(0);

    await expect(
      prisma.musicRelease.create({
        data: {
          workId: work.id,
          actorRef: actor,
          artistProfileId: profile,
          title: `Duplicado ${stamp}`,
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "indie",
          status: "DRAFT",
          version: 9,
          supersedesReleaseId: origin.id,
          draftIdempotencyKey: `${stamp}-dup`,
        },
      })
    ).rejects.toBeInstanceOf(Prisma.PrismaClientKnownRequestError);

    try {
      await createSuccessorDraft(
        {
          originReleaseId: origin.id,
          actorRef: actor,
          artistProfileId: profile,
          draftIdempotencyKey: `${stamp}-other`,
        },
        prisma
      );
      throw new Error("SECOND_CHILD_CREATED");
    } catch (error) {
      expect(error).toBeInstanceOf(DraftServiceError);
      expect((error as DraftServiceError).code).toBe("SUCCESSOR_EXISTS");
      expect((error as DraftServiceError).message).toBe("SUCCESSOR_EXISTS");
    }

    await prisma.musicRelease.update({
      where: { id: child.release.id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
    const grandchild = await createSuccessorDraft(
      {
        originReleaseId: child.release.id,
        actorRef: actor,
        artistProfileId: profile,
        draftIdempotencyKey: `${stamp}-grand`,
      },
      prisma
    );
    releaseIds.unshift(grandchild.release.id);
    expect(grandchild.release.supersedesReleaseId).toBe(child.release.id);

    const siblings = await prisma.musicRelease.count({
      where: { supersedesReleaseId: origin.id },
    });
    expect(siblings).toBe(1);

    const stored = await prisma.musicRelease.findUniqueOrThrow({ where: { id: origin.id } });
    expect(stored.status).toBe("PUBLISHED");
    expect(stored.title).toBe(`Origen ${stamp}`);
    expect(stored.version).toBe(1);
    expect(await prisma.pilotCheckoutOrder.count({ where: { releaseId: { in: releaseIds } } })).toBe(0);
    expect(assessUsdcDepositPolicy(84532).depositsEnabled).toBe(false);
    expect(evaluateSepoliaActivation({}).accessGranted).toBe(false);
    expect(HTTP_PUBLISH_DEV_ACTIVATION).toBe(false);
  });
});
