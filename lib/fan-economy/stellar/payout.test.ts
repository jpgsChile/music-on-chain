import type { PrismaClient } from "@prisma/client";
import { Keypair } from "@stellar/stellar-sdk";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "@/app/api/fan-economy/route";
import { issueActorSession } from "@/lib/auth/actorSession";
import { PRIVY_ISSUER } from "@/lib/c-bind/fromPrivy";
import { createPrismaCBindStore } from "@/lib/c-bind/prismaStore";
import { provisionThenBind } from "@/lib/c-bind/session";
import { closeIsolatedPrisma, openIsolatedPrisma, reopenPrisma } from "@/lib/persistence/testDatabase";
import {
  acceptMission,
  authorizeReward,
  createCampaign,
  createMission,
  fanDesk,
  recordVerification,
  redeemReward,
  submitEvidence,
} from "@/lib/fan-economy/service";
import { sep53MessageDigest } from "./sep53";
import { beginStellarWalletChallenge, verifyStellarWalletOwnership } from "./wallet";
import { reserveStellarPayout } from "./payout";
import { confirmPayoutFromHistoricalEvidence, evidenceLanes, reconcileStellarPayout } from "./reconcile";
import { redeemWithTrust, releaseWithTrust } from "@/lib/fan-economy/trust/flow";
import type { FanEconomyTrustExecution } from "@/lib/fan-economy/trust/port";

const ARTIST = "moc:actor:11111111-1111-4111-8111-111111111111";
const FAN = "moc:actor:22222222-2222-4222-8222-222222222222";
const OTHER = "moc:actor:33333333-3333-4333-8333-333333333333";
const USDC = { asset: "USDC", scale: 6 };

async function granted(prisma: PrismaClient, units = 5_000_000n) {
  await prisma.actor.createMany({
    data: [{ actorRef: ARTIST }, { actorRef: FAN }, { actorRef: OTHER }],
    skipDuplicates: true,
  });
  const campaign = await createCampaign(
    { artistActorRef: ARTIST, title: "Campaign", committed: { units, ...USDC } },
    prisma,
  );
  const mission = await createMission(
    {
      artistActorRef: ARTIST,
      campaignId: campaign.id,
      title: "Mission",
      criterion: "Send a note",
      maximumReward: { units, ...USDC },
      assignmentMode: "fan-accept",
    },
    prisma,
  );
  const assignment = await acceptMission({ fanActorRef: FAN, missionId: mission.id }, prisma);
  const evidence = await submitEvidence(
    { fanActorRef: FAN, assignmentId: assignment.id, statement: "Shared the release." },
    prisma,
  );
  await recordVerification(
    { verifierActorRef: ARTIST, assignmentId: assignment.id, evidenceId: evidence.id, outcome: "accepted" },
    prisma,
  );
  const reward = await authorizeReward(
    { artistActorRef: ARTIST, assignmentId: assignment.id, amount: { units, ...USDC } },
    prisma,
  );
  const work = await prisma.musicalWork.create({ data: { actorRef: ARTIST, title: "Work" } });
  const release = await prisma.musicRelease.create({
    data: {
      workId: work.id,
      actorRef: ARTIST,
      title: "Release",
      releaseType: "single",
      language: "es",
      primaryGenre: "pop",
    },
  });
  await prisma.participation.create({
    data: { releaseId: release.id, displayName: "Artist", actorRef: ARTIST, role: "performer", revenueSharePercent: 100 },
  });
  return { reward, release };
}

async function prove(prisma: PrismaClient, actorRef: string, key = Keypair.random()) {
  const started = await beginStellarWalletChallenge(actorRef, prisma);
  const row = await prisma.stellarWalletCapability.findUniqueOrThrow({
    where: { actorRef_network: { actorRef, network: "testnet" } },
  });
  await verifyStellarWalletOwnership(actorRef, {
    publicAddress: key.publicKey(),
    signature: Buffer.from(key.sign(sep53MessageDigest(row.challengeMessage ?? ""))).toString("base64"),
  }, prisma);
  expect(started.digestHex).toBeTruthy();
  return key;
}

describe("Stellar payout reservation", () => {
  let database: Awaited<ReturnType<typeof openIsolatedPrisma>> | undefined;

  afterEach(async () => {
    if (database) await closeIsolatedPrisma(database.client, database.file);
  });

  it("reserves once, rejects a cross-actor spend, and blocks the same balance from support", async () => {
    database = await openIsolatedPrisma();
    const prisma = database.client;
    const { reward, release } = await granted(prisma);
    const key = await prove(prisma, FAN);
    const units = 5_000_000n;

    const first = await reserveStellarPayout({
      actorRef: FAN,
      rewardEntitlementId: reward.id,
      units,
      idempotencyKey: "payout-once-1",
    }, prisma);
    const again = await reserveStellarPayout({
      actorRef: FAN,
      rewardEntitlementId: reward.id,
      units,
      idempotencyKey: "payout-once-1",
    }, prisma);
    expect(again.id).toBe(first.id);
    expect(again.beneficiary).toBe(key.publicKey());
    expect(again.executionStatus).toBe("NOT_SUBMITTED");

    await expect(reserveStellarPayout({
      actorRef: FAN,
      rewardEntitlementId: reward.id,
      units: 1n,
      idempotencyKey: "payout-once-1",
    }, prisma)).rejects.toMatchObject({ code: "PAYOUT_PAYLOAD_CONFLICT" });

    await expect(reserveStellarPayout({
      actorRef: OTHER,
      rewardEntitlementId: reward.id,
      units: 1n,
      idempotencyKey: "payout-other-1",
    }, prisma)).rejects.toMatchObject({ code: "FORBIDDEN" });

    const desk = await fanDesk(FAN, prisma);
    expect(desk.purchasingPower[0]?.units ?? "0").toBe("0");
    await expect(redeemReward({
      fanActorRef: FAN,
      rewardEntitlementId: reward.id,
      amount: { units: 1n, ...USDC },
      redemptionId: "redeem-after-reserve",
      releaseId: release.id,
    }, prisma)).rejects.toMatchObject({ code: "INSUFFICIENT_REMAINING" });

    const reopened = await reopenPrisma(database.file);
    const persisted = await reopened.stellarPayoutIntent.findUniqueOrThrow({ where: { id: first.id } });
    const rewardRow = await reopened.rewardEntitlement.findUniqueOrThrow({ where: { id: reward.id } });
    expect(persisted.reservationState).toBe("RESERVED");
    expect(rewardRow.reservedUnits).toBe(units.toString());
    expect(rewardRow.consumedUnits).toBe("0");
    await reopened.$disconnect();
  });

  it("lets only one of a concurrent support and payout spend the balance", async () => {
    database = await openIsolatedPrisma();
    const prisma = database.client;
    const { reward, release } = await granted(prisma, 4_000_000n);
    await prove(prisma, FAN);
    const results = await Promise.allSettled([
      reserveStellarPayout({
        actorRef: FAN,
        rewardEntitlementId: reward.id,
        units: 4_000_000n,
        idempotencyKey: "payout-race-01",
      }, prisma),
      redeemReward({
        fanActorRef: FAN,
        rewardEntitlementId: reward.id,
        amount: { units: 4_000_000n, ...USDC },
        redemptionId: "redeem-race-001",
        releaseId: release.id,
      }, prisma),
      reserveStellarPayout({
        actorRef: FAN,
        rewardEntitlementId: reward.id,
        units: 4_000_000n,
        idempotencyKey: "payout-race-02",
      }, prisma),
    ]);
    expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
    const row = await prisma.rewardEntitlement.findUniqueOrThrow({ where: { id: reward.id } });
    expect(BigInt(row.consumedUnits) + BigInt(row.reservedUnits)).toBe(4_000_000n);
    expect(await prisma.stellarPayoutIntent.count() + await prisma.redemption.count()).toBe(1);
  });

  it("blocks public reservations and keeps historical evidence separate from execution", async () => {
    database = await openIsolatedPrisma();
    const prisma = database.client;
    const bound = await provisionThenBind(createPrismaCBindStore(prisma), {
      authSubject: { issuer: PRIVY_ISSUER, subject: "did:privy:payout-fan" },
      proof: { sufficient: true },
    });
    if (!bound.ok) throw new Error("bind failed");
    const { reward } = await granted(prisma);
    await prisma.actor.upsert({ where: { actorRef: bound.value.actorRef }, update: {}, create: { actorRef: bound.value.actorRef } });
    await prisma.rewardEntitlement.update({ where: { id: reward.id }, data: { fanActorRef: bound.value.actorRef } });
    await prisma.missionAssignment.updateMany({ data: { fanActorRef: bound.value.actorRef } });
    const key = await prove(prisma, bound.value.actorRef);
    const issued = await issueActorSession({
      actorRef: bound.value.actorRef,
      issuer: PRIVY_ISSUER,
      subject: "did:privy:payout-fan",
    }, prisma);
    const response = await POST(new NextRequest("http://localhost/api/fan-economy", {
      method: "POST",
      headers: { cookie: `moc_actor_session=${issued.token}`, "content-type": "application/json" },
      body: JSON.stringify({
        command: "reserveStellarPayout",
        rewardEntitlementId: reward.id,
        units: "1000",
        idempotencyKey: "payout-http-1",
        beneficiary: Keypair.random().publicKey(),
        actorRef: OTHER,
      }),
    }));
    const json = await response.json();
    expect(response.status).toBe(403);
    expect(json.error).toBe("PAYOUT_RESERVATION_DISABLED");
    expect(await prisma.stellarPayoutIntent.count()).toBe(0);
    const unchanged = await prisma.rewardEntitlement.findUniqueOrThrow({ where: { id: reward.id } });
    expect(unchanged.reservedUnits).toBe("0");
    expect(unchanged.version).toBe(reward.version);

    const fixture = await reserveStellarPayout({
      actorRef: bound.value.actorRef,
      rewardEntitlementId: reward.id,
      units: 1000n,
      idempotencyKey: "payout-fixture-1",
    }, prisma);
    expect(fixture.beneficiary).toBe(key.publicKey());
    const before = await prisma.economicChainEvidence.count();
    const reconciled = await reconcileStellarPayout(bound.value.actorRef, fixture.id, prisma);
    expect(reconciled.executionStatus).toBe("NOT_SUBMITTED");
    expect(reconciled.reconciliationNote).toBe("not_submitted_no_chain_lookup");
    expect(await prisma.economicChainEvidence.count()).toBe(before);
    expect(evidenceLanes({
      historicalTestnetId: "historical-testnet",
      mocPayoutId: reconciled.id,
    })).toEqual({
      historicalTestnet: "historical-testnet",
      mocExecution: reconciled.id,
      confirmedByHistoricalEvidence: false,
    });
    expect(() => confirmPayoutFromHistoricalEvidence()).toThrowError(/HISTORICAL_EVIDENCE_NOT_EXECUTION/);
    await expect(POST(new NextRequest("http://localhost/api/fan-economy", {
      method: "POST",
      headers: { cookie: `moc_actor_session=${issued.token}`, "content-type": "application/json" },
      body: JSON.stringify({ command: "submitStellarPayout", payoutId: reconciled.id }),
    }))).resolves.toMatchObject({ status: 400 });
    expect((await prisma.stellarPayoutIntent.findUniqueOrThrow({ where: { id: reconciled.id } })).executionStatus).toBe("NOT_SUBMITTED");
  });

  it("blocks the direct Soroban write paths when a reward has a reservation", async () => {
    database = await openIsolatedPrisma();
    const prisma = database.client;
    const { reward, release } = await granted(prisma);
    await prove(prisma, FAN);
    await reserveStellarPayout({
      actorRef: FAN,
      rewardEntitlementId: reward.id,
      units: 1_000_000n,
      idempotencyKey: "trust-conflict-1",
    }, prisma);
    const bindCapability = vi.fn();
    const trust = { bindCapability } as unknown as FanEconomyTrustExecution;
    const request = {
      fanActorRef: FAN,
      rewardEntitlementId: reward.id,
      amount: { units: 1n, ...USDC },
    };
    await expect(releaseWithTrust({
      ...request,
      commandId: "trust-release-blocked",
    }, prisma, trust)).rejects.toMatchObject({ code: "PAYOUT_RESERVATION_CONFLICT" });
    await expect(redeemWithTrust({
      ...request,
      releaseId: release.id,
      redemptionId: "trust-redeem-blocked",
    }, prisma, trust)).rejects.toMatchObject({ code: "PAYOUT_RESERVATION_CONFLICT" });
    expect(bindCapability).not.toHaveBeenCalled();
  });
});
