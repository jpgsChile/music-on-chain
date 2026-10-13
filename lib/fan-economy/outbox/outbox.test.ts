import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { applyObservedEvent } from "@/lib/fan-economy/events/ingest";
import type { ObservedEvent } from "@/lib/fan-economy/events/decide";
import { hex32, redemptionHash, releaseHash } from "@/lib/fan-economy/trust/canonical";
import {
  acceptMission,
  authorizeReward,
  createCampaign,
  createMission,
  recordVerification,
  redeemReward,
  submitEvidence,
} from "@/lib/fan-economy/service";
import { enqueuePublicationIntent } from "@/lib/fan-economy/outbox/intent";
import {
  MAX_MANUAL_RECOVERIES,
  processDuePublicationIntents,
  processPublicationIntent,
  recoverPublicationIntent,
  type PublicationChain,
} from "@/lib/fan-economy/outbox/processor";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";

const ARTIST = "moc:actor:11111111-1111-4111-8111-111111111111";
const FAN = "moc:actor:22222222-2222-4222-8222-222222222222";
const STRANGER = "moc:actor:33333333-3333-4333-8333-333333333333";
const USDC = { asset: "USDC", scale: 6 };
const CONTRACT = "CDLQPK73RFCLHZ5FIT3W3UI3SW54PGTYXECFPXXISVFHCFSKZJ72UOYI";
const TARGET = { network: "testnet", contractId: CONTRACT };
const TX = "254c5bf94602f0b0dda45d52fc44720186e462e3c7d018e8e467975029d7922a";

class FakeChain implements PublicationChain {
  locks = 0;
  lockedHash: string | null = null;
  mode: "ok" | "down" | "timeout" | "unknown" | "foreign" = "ok";
  delayMs = 0;
  duringLock: (() => Promise<void>) | null = null;

  constructor(private readonly expected: string) {}

  async getRedemption() {
    if (this.mode === "down") throw new Error("RPC_DOWN");
    if (!this.lockedHash) return null;
    return { status: "locked" as const, materializationHash: this.lockedHash, distributionHash: "aa".repeat(32) };
  }

  async lockRedemption() {
    if (this.delayMs) await new Promise((resolve) => setTimeout(resolve, this.delayMs));
    this.locks += 1;
    if (this.duringLock) await this.duringLock();
    if (this.mode === "timeout") {
      this.lockedHash = this.expected;
      throw new Error("TIMEOUT");
    }
    if (this.mode === "unknown") {
      this.lockedHash = this.expected;
      return { status: "unknown" as const, transactionHash: TX, materializationHash: null };
    }
    if (this.mode === "foreign") {
      return { status: "locked" as const, transactionHash: TX, ledger: 9, materializationHash: "00".repeat(32) };
    }
    this.lockedHash = this.expected;
    return { status: "locked" as const, transactionHash: TX, ledger: 9, materializationHash: this.expected };
  }
}

describe("soroban publication outbox", { timeout: 40_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
  });

  async function db() {
    const opened = await openIsolatedPrisma();
    client = opened.client;
    file = opened.file;
    return opened.client;
  }

  async function releaseWith(prisma: PrismaClient) {
    const work = await prisma.musicalWork.create({ data: { actorRef: ARTIST, title: "Synthetic work" } });
    await prisma.actor.upsert({ where: { actorRef: ARTIST }, update: {}, create: { actorRef: ARTIST } });
    const release = await prisma.musicRelease.create({
      data: {
        workId: work.id,
        actorRef: ARTIST,
        title: "Synthetic release",
        releaseType: "single",
        language: "es",
        primaryGenre: "pop",
      },
    });
    await prisma.participation.create({
      data: { releaseId: release.id, displayName: "Artist", actorRef: ARTIST, role: "performer", revenueSharePercent: 100 },
    });
    return release;
  }

  async function granted(prisma: PrismaClient) {
    const campaign = await createCampaign(
      { artistActorRef: ARTIST, title: "Campaign", committed: { units: 10_000_000n, ...USDC } },
      prisma
    );
    const mission = await createMission(
      {
        artistActorRef: ARTIST,
        campaignId: campaign.id,
        title: "Mission",
        criterion: "Send a note",
        maximumReward: { units: 1_000_000n, ...USDC },
        assignmentMode: "fan-accept",
      },
      prisma
    );
    const assignment = await acceptMission({ fanActorRef: FAN, missionId: mission.id }, prisma);
    const evidence = await submitEvidence({ fanActorRef: FAN, assignmentId: assignment.id, statement: "done" }, prisma);
    await recordVerification(
      { verifierActorRef: ARTIST, assignmentId: assignment.id, evidenceId: evidence.id, outcome: "accepted" },
      prisma
    );
    return authorizeReward(
      { artistActorRef: ARTIST, assignmentId: assignment.id, amount: { units: 1_000_000n, ...USDC } },
      prisma
    );
  }

  async function record(prisma: PrismaClient, redemptionId: string) {
    const reward = await granted(prisma);
    const release = await releaseWith(prisma);
    const redeemed = await redeemReward(
      {
        fanActorRef: FAN,
        rewardEntitlementId: reward.id,
        amount: { units: 1_000_000n, ...USDC },
        redemptionId,
        releaseId: release.id,
      },
      prisma,
      async (tx, recorded) => {
        await enqueuePublicationIntent(tx, recorded, {});
      }
    );
    const intent = await prisma.sorobanPublicationIntent.findUniqueOrThrow({ where: { redemptionId } });
    return { redeemed, intent, release };
  }

  async function quiet(prisma: PrismaClient) {
    expect(await prisma.economicPayment.count()).toBe(0);
    expect(await prisma.economicSettlement.count()).toBe(0);
  }

  it("keeps a pending intent when the processor has not run", async () => {
    const prisma = await db();
    const { intent, redeemed } = await record(prisma, "redeem-restart-before");
    expect(intent.state).toBe("PENDING");
    expect(intent.attemptCount).toBe(0);
    expect(intent.payload).toMatchObject({ operation: "lock_redemption", amount: "1000000" });
    expect(JSON.stringify(intent.payload)).not.toMatch(/secret|seed|@/i);
    expect(await prisma.economicRevenue.count()).toBe(1);
    expect(redeemed.policyId).toBe("moc-redemption-fee-v1");
    const revenue = await prisma.economicRevenue.findUniqueOrThrow({ where: { id: redeemed.revenueId } });
    expect(revenue.protocolFeeBps).toBe(0);
    expect(revenue.fundingStatus).toBeNull();
    await quiet(prisma);
  });

  it("keeps the economy when the chain is down after commit", async () => {
    const prisma = await db();
    const { intent } = await record(prisma, "redeem-rpc-down");
    const chain = new FakeChain(intent.economicHash);
    chain.mode = "down";
    const result = await processPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, chain, target: TARGET });
    expect(result.state).toBe("RETRYABLE_FAILURE");
    expect(result.submitted).toBe(false);
    expect(chain.locks).toBe(0);
    expect(await prisma.economicRevenue.count()).toBe(1);
    expect(await prisma.economicEntitlement.count()).toBe(1);
    expect(await prisma.redemption.count()).toBe(1);
    await quiet(prisma);
  });

  it("confirms a timed-out send by reading the same commitment", async () => {
    const prisma = await db();
    const { intent } = await record(prisma, "redeem-timeout");
    const chain = new FakeChain(intent.economicHash);
    chain.mode = "timeout";
    const first = await processPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, chain, target: TARGET });
    expect(first.state).toBe("SUBMITTED");
    expect(chain.locks).toBe(1);
    const later = new Date(Date.now() + 120_000);
    const second = await processPublicationIntent({
      client: prisma,
      redemptionId: intent.redemptionId,
      chain,
      target: TARGET,
      now: later,
    });
    expect(second.state).toBe("CONFIRMED");
    expect(chain.locks).toBe(1);
    await quiet(prisma);
  });

  it("does not resend after an unknown receipt once the chain shows the same commitment", async () => {
    const prisma = await db();
    const { intent } = await record(prisma, "redeem-unknown");
    const chain = new FakeChain(intent.economicHash);
    chain.mode = "unknown";
    const first = await processPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, chain, target: TARGET });
    expect(first).toEqual({ state: "SUBMITTED", submitted: true });
    const second = await processPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, chain, target: TARGET });
    expect(second.state).toBe("CONFIRMED");
    expect(chain.locks).toBe(1);
    const evidence = await prisma.economicChainEvidence.findFirstOrThrow();
    expect(evidence.state).toBe("confirmed");
    await quiet(prisma);
  });

  it("lets only one of two workers submit the lock", async () => {
    const prisma = await db();
    const { intent } = await record(prisma, "redeem-workers");
    const chain = new FakeChain(intent.economicHash);
    chain.delayMs = 80;
    const [left, right] = await Promise.all([
      processPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, chain, target: TARGET, workerId: "left" }),
      processPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, chain, target: TARGET, workerId: "right" }),
    ]);
    expect(chain.locks).toBe(1);
    expect([left, right].filter((row) => row.submitted)).toHaveLength(1);
    expect([left.state, right.state]).toContain("CONFIRMED");
    expect((await prisma.sorobanPublicationIntent.findUniqueOrThrow({ where: { id: intent.id } })).state).toBe("CONFIRMED");
    expect(await prisma.economicRevenue.count()).toBe(1);
    expect(await prisma.economicEntitlement.count()).toBe(1);
  });

  it("retries the stored payload and refuses a different on-chain commitment", async () => {
    const prisma = await db();
    const { intent } = await record(prisma, "redeem-payload");
    const stored = JSON.stringify(intent.payload);
    const chain = new FakeChain(intent.economicHash);
    const confirmed = await processPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, chain, target: TARGET });
    expect(confirmed.state).toBe("CONFIRMED");
    const again = await processPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, chain, target: TARGET });
    expect(again.state).toBe("CONFIRMED");
    expect(chain.locks).toBe(1);
    const unchanged = await prisma.sorobanPublicationIntent.findUniqueOrThrow({ where: { id: intent.id } });
    expect(JSON.stringify(unchanged.payload)).toBe(stored);

    const foreign = await record(prisma, "redeem-foreign");
    const other = new FakeChain(foreign.intent.economicHash);
    other.lockedHash = "11".repeat(32);
    const conflict = await processPublicationIntent({
      client: prisma,
      redemptionId: foreign.intent.redemptionId,
      chain: other,
      target: TARGET,
    });
    expect(conflict.state).toBe("PERMANENT_CONFLICT");
    expect(other.locks).toBe(0);
    await expect(
      recoverPublicationIntent({ client: prisma, redemptionId: foreign.intent.redemptionId, actorRef: FAN })
    ).rejects.toMatchObject({ code: "PAYLOAD_CONFLICT" });
  });

  it("treats a mutated stored payload as a permanent conflict", async () => {
    const prisma = await db();
    const { intent } = await record(prisma, "redeem-mutated");
    const payload = { ...(intent.payload as object), economicHash: "ab".repeat(32) };
    await prisma.sorobanPublicationIntent.update({ where: { id: intent.id }, data: { payload } });
    const chain = new FakeChain(intent.economicHash);
    const result = await processPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, chain, target: TARGET });
    expect(result.state).toBe("PERMANENT_CONFLICT");
    expect(chain.locks).toBe(0);
  });

  it("confirms from a matching ingest and ignores a repeated event", async () => {
    const prisma = await db();
    const { intent, redeemed } = await record(prisma, "redeem-ingest");
    const revenues = await prisma.economicRevenue.count();
    const entitlements = await prisma.economicEntitlement.count();
    const observed: ObservedEvent = {
      pagingToken: "page-1",
      ledger: 20,
      transactionHash: TX,
      contractId: CONTRACT,
      eventType: "RedemptionLocked",
      canonicalHash: hex32(redemptionHash(intent.redemptionId)),
      amount: "1000000",
      successful: true,
    };
    const snapshot = {
      status: "locked" as const,
      grantId: redeemed.revenueId,
      distributionHash: intent.distributionHash,
      materializationHash: intent.economicHash,
      amount: "1000000",
      targetHash: hex32(releaseHash((intent.payload as { releaseId: string }).releaseId)),
    };
    const deps = {
      client: prisma,
      source: {
        latest: async () => ({ latestLedger: 1, oldestLedger: 1 }),
        getEvents: async () => ({ events: [], cursor: "", latestLedger: 1 }),
      },
      chain: { getRedemption: async () => snapshot },
      network: "testnet" as const,
      contractId: CONTRACT,
    };
    expect(await applyObservedEvent(observed, deps)).toBe("MATCHED");
    expect((await prisma.sorobanPublicationIntent.findUniqueOrThrow({ where: { id: intent.id } })).state).toBe("CONFIRMED");
    expect(await applyObservedEvent(observed, deps)).toBe("DUPLICATE");
    expect(await applyObservedEvent({ ...observed, pagingToken: "page-2" }, deps)).toBe("MATCHED");
    expect(await prisma.economicRevenue.count()).toBe(revenues);
    expect(await prisma.economicEntitlement.count()).toBe(entitlements);
    expect(await prisma.sorobanPublicationIntent.count()).toBe(1);
    await quiet(prisma);
  });

  it("stops automatic retries and allows the owner to requeue the same payload", async () => {
    const prisma = await db();
    const { intent } = await record(prisma, "redeem-exhausted");
    const payload = JSON.stringify(intent.payload);
    const chain = new FakeChain(intent.economicHash);
    chain.mode = "down";
    let clock = Date.now();
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const result = await processPublicationIntent({
        client: prisma,
        redemptionId: intent.redemptionId,
        chain,
        target: TARGET,
        now: new Date(clock),
      });
      expect(result.state).toBe("RETRYABLE_FAILURE");
      clock += 120_000;
    }
    const blocked = await processPublicationIntent({
      client: prisma,
      redemptionId: intent.redemptionId,
      chain,
      target: TARGET,
      now: new Date(clock),
    });
    expect(blocked.state).toBe("RETRYABLE_FAILURE");
    expect((await prisma.sorobanPublicationIntent.findUniqueOrThrow({ where: { id: intent.id } })).lastError).toBe("ATTEMPTS_EXHAUSTED");
    await expect(
      recoverPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, actorRef: STRANGER })
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const recovered = await recoverPublicationIntent({
      client: prisma,
      redemptionId: intent.redemptionId,
      actorRef: STRANGER,
      env: { MOC_RECONCILIATION_OPERATORS: STRANGER },
    });
    expect(recovered.state).toBe("PENDING");
    const requeued = await prisma.sorobanPublicationIntent.findUniqueOrThrow({ where: { id: intent.id } });
    expect(requeued.attemptCount).toBe(0);
    expect(JSON.stringify(requeued.payload)).toBe(payload);
    chain.mode = "ok";
    const done = await processPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, chain, target: TARGET });
    expect(done.state).toBe("CONFIRMED");
    expect(chain.locks).toBe(1);
    await quiet(prisma);
  });

  it("does not create an outbox for a historical redemption and keeps fundingStatus", async () => {
    const prisma = await db();
    const reward = await granted(prisma);
    const release = await releaseWith(prisma);
    const redeemed = await redeemReward(
      {
        fanActorRef: FAN,
        rewardEntitlementId: reward.id,
        amount: { units: 1_000_000n, ...USDC },
        redemptionId: "redeem-historical",
        releaseId: release.id,
      },
      prisma
    );
    expect(await prisma.sorobanPublicationIntent.count()).toBe(0);
    const revenue = await prisma.economicRevenue.findUniqueOrThrow({ where: { id: redeemed.revenueId } });
    expect(revenue.fundingStatus).toBeNull();
    const columns = await prisma.$queryRaw<{ column_name: string }[]>`
      SELECT column_name FROM information_schema.columns
      WHERE table_name = 'EconomicRevenue' AND column_name = 'fundingStatus'
    `;
    const table = await prisma.$queryRaw<{ table_name: string }[]>`
      SELECT table_name FROM information_schema.tables WHERE table_name = 'SorobanPublicationIntent'
    `;
    expect(columns).toHaveLength(1);
    expect(table).toHaveLength(1);
    await quiet(prisma);
  });

  it("does not let a worker confirm after its lease was taken", async () => {
    const prisma = await db();
    const { intent } = await record(prisma, "redeem-fence");
    const started = new Date();
    const owner = new FakeChain(intent.economicHash);
    const intruder = new FakeChain(intent.economicHash);
    intruder.lockedHash = "11".repeat(32);
    owner.duringLock = async () => {
      await processPublicationIntent({
        client: prisma,
        redemptionId: intent.redemptionId,
        chain: intruder,
        target: TARGET,
        workerId: "intruder",
        now: new Date(started.getTime() + 60_000),
      });
    };
    const result = await processPublicationIntent({
      client: prisma,
      redemptionId: intent.redemptionId,
      chain: owner,
      target: TARGET,
      workerId: "owner",
      now: started,
    });
    expect(result.state).toBe("PERMANENT_CONFLICT");
    expect(intruder.locks).toBe(0);
    const stored = await prisma.sorobanPublicationIntent.findUniqueOrThrow({ where: { id: intent.id } });
    expect(stored.state).toBe("PERMANENT_CONFLICT");
    expect(stored.leaseOwner).toBeNull();
  });

  it("refuses a network outside testnet and keeps the first contract id", async () => {
    const prisma = await db();
    const forbidden = await record(prisma, "redeem-mainnet");
    const chain = new FakeChain(forbidden.intent.economicHash);
    const blocked = await processPublicationIntent({
      client: prisma,
      redemptionId: forbidden.intent.redemptionId,
      chain,
      target: { network: "mainnet", contractId: CONTRACT },
    });
    expect(blocked.state).toBe("PERMANENT_CONFLICT");
    expect(chain.locks).toBe(0);
    const stored = await prisma.sorobanPublicationIntent.findUniqueOrThrow({ where: { id: forbidden.intent.id } });
    expect(stored.network).toBe("unconfigured");
    expect(stored.lastError).toBe("NETWORK_FORBIDDEN");

    const bound = await record(prisma, "redeem-bound");
    const first = new FakeChain(bound.intent.economicHash);
    first.mode = "down";
    await processPublicationIntent({
      client: prisma,
      redemptionId: bound.intent.redemptionId,
      chain: first,
      target: TARGET,
    });
    const moved = await processPublicationIntent({
      client: prisma,
      redemptionId: bound.intent.redemptionId,
      chain: new FakeChain(bound.intent.economicHash),
      target: { network: "testnet", contractId: "C" + "A".repeat(54) + "B" },
      now: new Date(Date.now() + 120_000),
    });
    expect(moved.state).toBe("PERMANENT_CONFLICT");
    const fixed = await prisma.sorobanPublicationIntent.findUniqueOrThrow({ where: { id: bound.intent.id } });
    expect(fixed.contractId).toBe(CONTRACT);
    expect(fixed.lastError).toBe("TARGET_CONFLICT");
  });

  it("caps manual recovery and refuses a live lease", async () => {
    const prisma = await db();
    const { intent } = await record(prisma, "redeem-recover-cap");
    await prisma.sorobanPublicationIntent.update({
      where: { id: intent.id },
      data: { state: "PROCESSING", leaseOwner: "worker", leaseUntil: new Date(Date.now() + 60_000) },
    });
    await expect(recoverPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, actorRef: FAN })).rejects.toMatchObject({
      code: "LEASE_HELD",
    });
    await prisma.sorobanPublicationIntent.update({
      where: { id: intent.id },
      data: { state: "RETRYABLE_FAILURE", leaseOwner: null, leaseUntil: null, lastError: "ATTEMPTS_EXHAUSTED" },
    });
    for (let index = 0; index < MAX_MANUAL_RECOVERIES; index += 1) {
      await prisma.sorobanPublicationIntent.update({
        where: { id: intent.id },
        data: { state: "RETRYABLE_FAILURE", lastError: "ATTEMPTS_EXHAUSTED" },
      });
      expect((await recoverPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, actorRef: FAN })).state).toBe("PENDING");
    }
    await prisma.sorobanPublicationIntent.update({
      where: { id: intent.id },
      data: { state: "RETRYABLE_FAILURE" },
    });
    await expect(recoverPublicationIntent({ client: prisma, redemptionId: intent.redemptionId, actorRef: FAN })).rejects.toMatchObject({
      code: "RECOVERY_EXHAUSTED",
    });
  });

  it("processes only due intents in one bounded pass", async () => {
    const prisma = await db();
    const due = await record(prisma, "redeem-due");
    const later = await record(prisma, "redeem-later");
    await prisma.sorobanPublicationIntent.update({
      where: { id: later.intent.id },
      data: { nextAttemptAt: new Date("9999-01-01T00:00:00.000Z") },
    });
    const chain = new FakeChain(due.intent.economicHash);
    const batch = await processDuePublicationIntents({ client: prisma, chain, target: TARGET, limit: 10 });
    expect(batch.processed).toBe(1);
    expect(batch.states).toEqual(["CONFIRMED"]);
    expect((await prisma.sorobanPublicationIntent.findUniqueOrThrow({ where: { id: later.intent.id } })).state).toBe("PENDING");
    await quiet(prisma);
  });
});
