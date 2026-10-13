import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type pg from "pg";
import { createRightsRepository } from "./rightsPersistence";
import { createStudioSovereignty } from "./studio";
import { acquireEphemeralPostgres, ensureP3Schema, openP3Client, releaseEphemeralPostgres } from "./p3Postgres";

const ARTIST = "moc:actor:11111111-1111-4111-8111-111111111111";
const LEFT = "moc:actor:22222222-2222-4222-8222-222222222222";
const RIGHT = "moc:actor:33333333-3333-4333-8333-333333333333";
const OUTSIDER = "moc:actor:44444444-4444-4444-8444-444444444444";

describe("multi-party agreement close on real PostgreSQL", () => {
  const opened: { pool: pg.Pool; prisma: PrismaClient }[] = [];

  beforeAll(async () => {
    await acquireEphemeralPostgres();
    await ensureP3Schema();
    for (let index = 0; index < 3; index += 1) opened.push(openP3Client());
    await opened[0].prisma.actor.createMany({
      data: [{ actorRef: ARTIST }, { actorRef: LEFT }, { actorRef: RIGHT }, { actorRef: OUTSIDER }],
      skipDuplicates: true,
    });
  }, 120_000);

  afterAll(async () => {
    for (const client of opened) {
      await client.prisma.$disconnect();
      await client.pool.end();
    }
    await releaseEphemeralPostgres();
  }, 30_000);

  it("accepts three consents once, freezes parties, and closes the agreement atomically", async () => {
    const pids = await Promise.all(
      opened.map((client) => client.prisma.$queryRaw<{ pid: number }[]>`SELECT pg_backend_pid() AS pid`)
    );
    expect(new Set(pids.map((rows) => Number(rows[0]?.pid))).size).toBe(3);

    const objectId = `release-${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const studio = createStudioSovereignty(opened[0].prisma);
    const declared = await studio.declare(ARTIST, {
      objectKind: "music_release",
      objectId,
      kind: "composition",
      statement: "Shared composition",
    });
    const claimId = declared.claim.id;
    const versionHash = declared.claim.versionHash;
    await studio.invite(ARTIST, claimId, [ARTIST, LEFT, RIGHT]);

    const consented = await Promise.all([
      createStudioSovereignty(opened[0].prisma).consent(ARTIST, claimId, versionHash),
      createStudioSovereignty(opened[1].prisma).consent(LEFT, claimId, versionHash),
      createStudioSovereignty(opened[2].prisma).consent(RIGHT, claimId, versionHash),
    ]);
    expect(consented.every((claim) => claim)).toBe(true);

    const stored = await opened[0].prisma.rightsClaim.findUnique({
      where: { id: claimId },
      include: { consents: true, parties: true },
    });
    expect(stored?.state).toBe("ACCEPTED");
    expect(stored?.legalTitle).toBe(false);
    expect(stored?.consents).toHaveLength(3);
    expect(new Set(stored?.consents.map((row) => row.payloadHash))).toEqual(new Set([versionHash]));

    await expect(studio.invite(ARTIST, claimId, [OUTSIDER])).rejects.toThrow("PARTIES_FROZEN");
    await expect(createStudioSovereignty(opened[1].prisma).consent(OUTSIDER, claimId, versionHash)).rejects.toThrow(
      "FORBIDDEN"
    );
    expect(await opened[0].prisma.rightsConsent.count({ where: { claimId } })).toBe(3);

    const agreement = await studio.openAgreement(ARTIST, [claimId]);
    expect(agreement.state).toBe("PENDING_CONSENT");
    const closed = await Promise.all([
      createStudioSovereignty(opened[0].prisma).closeAgreement(ARTIST, agreement.id),
      createStudioSovereignty(opened[1].prisma).closeAgreement(LEFT, agreement.id),
    ]);
    expect(closed.every((row) => row?.state === "ACCEPTED")).toBe(true);
    expect(await opened[0].prisma.rightsAgreement.count({ where: { id: agreement.id, state: "ACCEPTED" } })).toBe(1);
    await expect(createStudioSovereignty(opened[2].prisma).closeAgreement(OUTSIDER, agreement.id)).rejects.toThrow(
      "FORBIDDEN"
    );

    const next = await createRightsRepository(opened[0].prisma).supersede(claimId, ARTIST, "Corrected credit");
    const stale = await createRightsRepository(opened[0].prisma).createAgreement(`stale-${claimId}`, [claimId]);
    await expect(studio.closeAgreement(ARTIST, stale.id)).rejects.toThrow("STALE_VERSION");
    await studio.invite(ARTIST, next.id, [LEFT]);
    await expect(studio.consent(LEFT, next.id, versionHash)).rejects.toThrow("CONSENT_VERSION_MISMATCH");

    const revenueId = `rev-${claimId}`;
    await opened[0].prisma.economicRevenue.create({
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
            id: `ent-${claimId}`,
            distributionId: `dist-${claimId}`,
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
    const dispute = await studio.openDispute(ARTIST, next.id, "Contested credit");
    expect(dispute.settlementEffect).toBe("NONE");
    const entitlement = await opened[0].prisma.economicEntitlement.findUnique({ where: { id: `ent-${claimId}` } });
    expect(entitlement?.units).toBe("90");
  });
});
