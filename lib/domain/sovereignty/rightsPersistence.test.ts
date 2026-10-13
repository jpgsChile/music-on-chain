import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type pg from "pg";
import { createRightsRepository } from "./rightsPersistence";
import { acquireEphemeralPostgres, ensureP3Schema, openP3Client, releaseEphemeralPostgres } from "./p3Postgres";

const ARTIST = "moc:actor:dddddddd-dddd-4ddd-8ddd-dddddddddddd";
const FAN = "moc:actor:eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee";
const OPERATOR = "moc:actor:ffffffff-ffff-4fff-8fff-ffffffffffff";

describe("persistent rights and disputes", () => {
  let opened: { pool: pg.Pool; prisma: PrismaClient } | undefined;
  let prisma: PrismaClient;

  beforeAll(async () => {
    await acquireEphemeralPostgres();
    await ensureP3Schema();
    opened = openP3Client();
    prisma = opened.prisma;
    await prisma.actor.createMany({
      data: [{ actorRef: ARTIST }, { actorRef: FAN }, { actorRef: OPERATOR }],
      skipDuplicates: true,
    });
  }, 120_000);

  afterAll(async () => {
    await opened?.prisma.$disconnect();
    await opened?.pool.end();
    await releaseEphemeralPostgres();
  });

  it("versions claims, blocks reused consent, and leaves entitlements untouched", async () => {
    const rights = createRightsRepository(prisma);
    const claimId = `claim-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const claim = await rights.createClaim({
      id: claimId,
      actorRef: ARTIST,
      objectKind: "music_release",
      objectId: claimId,
      kind: "composition",
      statement: "Declared composition share",
    });
    expect(claim.legalTitle).toBe(false);
    expect(claim.state).toBe("DRAFT");
    await rights.declare(claim.id, ARTIST);
    await rights.requestConsent(claim.id, ARTIST, [FAN]);
    await expect(
      rights.recordConsent({
        claimId: claim.id,
        sessionActorRef: OPERATOR,
        onBehalfOf: FAN,
        payloadHash: claim.versionHash,
      })
    ).rejects.toThrow("FORBIDDEN");
    const accepted = await rights.recordConsent({
      claimId: claim.id,
      sessionActorRef: FAN,
      payloadHash: claim.versionHash,
    });
    expect(accepted?.state).toBe("ACCEPTED");
    await rights.recordConsent({
      claimId: claim.id,
      sessionActorRef: FAN,
      payloadHash: claim.versionHash,
    });
    const next = await rights.supersede(claim.id, ARTIST, "Corrected composition share");
    expect(next.version).toBe(2);
    expect(next.versionHash).not.toBe(claim.versionHash);
    const previous = await prisma.rightsClaim.findUnique({ where: { id: claim.id } });
    expect(previous?.state).toBe("SUPERSEDED");
    expect(previous?.statement).toBe("Declared composition share");
    await rights.requestConsent(next.id, ARTIST, [FAN]);
    await expect(
      rights.recordConsent({
        claimId: next.id,
        sessionActorRef: FAN,
        payloadHash: claim.versionHash,
      })
    ).rejects.toThrow("CONSENT_VERSION_MISMATCH");

    const revenueId = `rev-rights-${claim.id}`;
    await prisma.economicRevenue.create({
      data: {
        id: revenueId,
        originKind: "sale",
        originId: revenueId,
        grossUnits: "100",
        protocolFeeUnits: "10",
        convenienceFeeUnits: "0",
        netUnits: "90",
        scale: 6,
        asset: "USDC",
        policyId: "moc-product-fee-v2",
        policyVersion: 2,
        protocolFeeBps: 1000,
        ruleId: "rule",
        occurredAt: new Date("2026-10-12T00:00:00.000Z"),
        entitlements: {
          create: {
            id: `ent-${claim.id}`,
            distributionId: `dist-${claim.id}`,
            actorRef: ARTIST,
            units: "90",
            scale: 6,
            asset: "USDC",
            shareBps: 9000,
            sourceKind: "participation",
            status: "recorded",
            createdAt: new Date("2026-10-12T00:00:00.000Z"),
          },
        },
      },
    });
    const before = await prisma.economicEntitlement.count({ where: { revenueId } });
    await rights.createAgreement(`agreement-${claim.id}`, [claim.id]);
    const after = await prisma.economicEntitlement.findUnique({ where: { id: `ent-${claim.id}` } });
    expect(before).toBe(1);
    expect(after?.units).toBe("90");
    await expect(
      prisma.$executeRaw`UPDATE "RightsClaim" SET "legalTitle" = true WHERE "id" = ${claim.id}`
    ).rejects.toThrow();
  });

  it("keeps dispute history and refuses an unauthorized actor", async () => {
    const rights = createRightsRepository(prisma);
    const claimId = `claim-dispute-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const claim = await rights.createClaim({
      id: claimId,
      actorRef: ARTIST,
      objectKind: "music_release",
      objectId: claimId,
      kind: "master",
      statement: "Declared master",
    });
    await rights.declare(claim.id, ARTIST);
    await expect(
      rights.openDispute({
        id: `dispute-denied-${claim.id}`,
        claimId: claim.id,
        sessionActorRef: OPERATOR,
        reason: "operator",
      })
    ).rejects.toThrow("FORBIDDEN");
    expect(await prisma.rightsDispute.count({ where: { claimId: claim.id } })).toBe(0);
    const dispute = await rights.openDispute({
      id: `dispute-${claim.id}`,
      claimId: claim.id,
      sessionActorRef: ARTIST,
      reason: "statement contested",
      occurredAt: new Date("2026-10-12T00:00:00.000Z"),
    });
    expect(dispute.settlementEffect).toBe("NONE");
    await rights.addEvidence({
      id: `evidence-${claim.id}`,
      disputeId: dispute.id,
      contentHash: "abc123",
      locator: "local:test",
    });
    await rights.transitionDispute({
      disputeId: dispute.id,
      sessionActorRef: ARTIST,
      to: "UNDER_REVIEW",
      reason: "review",
    });
    await expect(
      rights.transitionDispute({
        disputeId: dispute.id,
        sessionActorRef: OPERATOR,
        to: "RESOLVED",
        reason: "operator",
      })
    ).rejects.toThrow("FORBIDDEN");
    await rights.transitionDispute({
      disputeId: dispute.id,
      sessionActorRef: ARTIST,
      to: "AWAITING_PARTIES",
      reason: "waiting",
    });
    await rights.transitionDispute({
      disputeId: dispute.id,
      sessionActorRef: ARTIST,
      to: "RESOLVED",
      reason: "recorded",
    });
    const appealed = await rights.transitionDispute({
      disputeId: dispute.id,
      sessionActorRef: ARTIST,
      to: "APPEALED",
      reason: "appeal",
    });
    expect(appealed?.state).toBe("APPEALED");
    expect(appealed?.events.length).toBe(5);
    const storedClaim = await prisma.rightsClaim.findUnique({ where: { id: claim.id } });
    expect(storedClaim?.statement).toBe("Declared master");
    expect(storedClaim?.state).toBe("DISPUTED");
    await expect(
      prisma.$executeRaw`UPDATE "RightsDispute" SET "settlementEffect" = 'HOLD' WHERE "id" = ${dispute.id}`
    ).rejects.toThrow();
  });
});
