import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { NextRequest } from "next/server";
import pg from "pg";
import { POST as createOrderRoute } from "@/app/api/payments/simulation/orders/route";
import { GET as readOrderRoute } from "@/app/api/payments/simulation/orders/[orderId]/route";
import { POST as attemptRoute } from "@/app/api/payments/simulation/orders/[orderId]/attempt/route";
import { issueActorSession } from "@/lib/auth/actorSession";
import { C_BIND_PROFILE } from "@/lib/c-bind/contract";
import { createCBindEngine } from "@/lib/c-bind/engine";
import { PRIVY_ISSUER } from "@/lib/c-bind/fromPrivy";
import { createPrismaCBindStore } from "@/lib/c-bind/prismaStore";
import { provisionThenBind } from "@/lib/c-bind/session";
import { installPrismaClient } from "@/lib/db";
import {
  MOC_PRODUCT_FEE_POLICY_V1,
  MOC_REDEMPTION_FEE_POLICY_V1,
} from "@/lib/domain/economics/policy";
import {
  acquireEphemeralPostgres,
  currentEphemeralPostgresUrl,
  ensureP3Schema,
  releaseEphemeralPostgres,
} from "@/lib/domain/sovereignty/p3Postgres";
import { SIMULATED_ORDER_ACCEPTED, SIMULATED_ORDER_EXPIRED, SIMULATED_ORDER_OPEN, SIMULATED_PAYMENT_ACCEPTED, SIMULATED_PAYMENT_OBSERVED, SIMULATED_PAYMENT_REJECTED, SIMULATED_RECONCILIATION_EXCEPTION, SIMULATED_RECONCILIATION_MATCHED } from "@/lib/domain/payments/simulation/constants";
import { assertSimulationPermitted, simulationDatabaseUrl } from "@/lib/domain/payments/simulation/guard";
import { assertSimulatedMoney } from "@/lib/domain/payments/simulation/snapshot";
import {
  accessDecision,
  createSimulatedPurchaseOrder,
  ensureSimulatedPaymentSchema,
  reconcileSimulatedOrder,
  simulatedLedgerSummary,
  submitSimulatedAttempt,
} from "@/lib/domain/payments/simulation/service";

const PROOF = { sufficient: true as const };
const TREASURY = "moc:actor:pay001c-treasury";
const ENV = {
  NODE_ENV: "test",
  MOC_PAY_SIMULATION: "1",
  MOC_PAY_SIMULATION_EPHEMERAL: "1",
  MOC_TREASURY_ACTOR_REF: TREASURY,
  MOC_SETTLEMENT_ADAPTER: "mock",
} as NodeJS.ProcessEnv;

const globalPrisma = globalThis as { prisma?: PrismaClient };

function cookieFor(token: string) {
  return `moc_actor_session=${token}`;
}

describe("simulated purchase vertical on ephemeral PostgreSQL", () => {
  let prior: PrismaClient | undefined;
  let pool: pg.Pool | undefined;
  let prisma: PrismaClient | undefined;
  let fan = "";
  let artist = "";
  let collaborator = "";
  let intruder = "";
  let revokedFan = "";
  let fanToken = "";
  let intruderToken = "";
  let revokedToken = "";
  let releaseId = "";
  let soloReleaseId = "";
  let dustReleaseId = "";
  const previousEnv = new Map<string, string | undefined>();

  beforeAll(async () => {
    for (const key of Object.keys(ENV)) {
      previousEnv.set(key, process.env[key]);
      process.env[key] = ENV[key];
    }
    prior = globalPrisma.prisma;
    previousEnv.set("DATABASE_URL", process.env.DATABASE_URL);
    previousEnv.set("MOC_P3_POSTGRES_URL", process.env.MOC_P3_POSTGRES_URL);
    delete process.env.MOC_P3_POSTGRES_URL;
    await acquireEphemeralPostgres();
    await ensureP3Schema();
    const markedUrl = simulationDatabaseUrl(currentEphemeralPostgresUrl());
    const ephemeralName = new URL(markedUrl).pathname.replace(/^\//, "");
    if (!/^moc_p[0-9]+$/.test(ephemeralName)) {
      throw new Error("SIMULATION_DATABASE_FORBIDDEN");
    }
    previousEnv.set("MOC_PAY_SIMULATION_DB_NAME", process.env.MOC_PAY_SIMULATION_DB_NAME);
    previousEnv.set("MOC_PAY_SIMULATION_DATABASE_URL", process.env.MOC_PAY_SIMULATION_DATABASE_URL);
    process.env.MOC_PAY_SIMULATION_DB_NAME = ephemeralName;
    process.env.MOC_PAY_SIMULATION_DATABASE_URL = markedUrl;
    process.env.DATABASE_URL = markedUrl;
    pool = new pg.Pool({ connectionString: markedUrl, max: 4 });
    prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
    installPrismaClient(prisma);
    await ensureSimulatedPaymentSchema(prisma, process.env);
    const bind = async (subject: string) => {
      const result = await provisionThenBind(createPrismaCBindStore(prisma!), {
        authSubject: { issuer: PRIVY_ISSUER, subject },
        proof: PROOF,
      });
      if (!result.ok) throw new Error(result.error);
      return result.value.actorRef;
    };
    fan = await bind("did:privy:pay001c-fan");
    artist = await bind("did:privy:pay001c-artist");
    collaborator = await bind("did:privy:pay001c-collaborator");
    intruder = await bind("did:privy:pay001c-intruder");
    revokedFan = await bind("did:privy:pay001c-revoked");
    await prisma.actor.create({ data: { actorRef: TREASURY } });
    fanToken = (await issueActorSession({ actorRef: fan, issuer: PRIVY_ISSUER, subject: "did:privy:pay001c-fan" }, prisma)).token;
    intruderToken = (await issueActorSession({ actorRef: intruder, issuer: PRIVY_ISSUER, subject: "did:privy:pay001c-intruder" }, prisma)).token;
    revokedToken = (await issueActorSession({ actorRef: revokedFan, issuer: PRIVY_ISSUER, subject: "did:privy:pay001c-revoked" }, prisma)).token;
    releaseId = await seedRelease(prisma, artist, [
      { actorRef: artist, percent: 70, name: "Artista" },
      { actorRef: collaborator, percent: 30, name: "Colaborador" },
    ]);
    soloReleaseId = await seedRelease(prisma, artist, [{ actorRef: artist, percent: 100, name: "Artista" }]);
    dustReleaseId = await seedRelease(prisma, artist, [
      { actorRef: artist, percent: 50, name: "Artista" },
      { actorRef: collaborator, percent: 50, name: "Colaborador" },
    ]);
    await prisma.economicRevenue.create({
      data: {
        id: "rev-pay001c-historical",
        originKind: "sale",
        originId: "hist-pay001c",
        grossUnits: "1000000",
        protocolFeeUnits: "50000",
        convenienceFeeUnits: "0",
        netUnits: "950000",
        scale: 6,
        asset: "USDC",
        policyId: MOC_PRODUCT_FEE_POLICY_V1.policyId,
        policyVersion: 1,
        protocolFeeBps: 500,
        convenienceFeeBps: 0,
        ruleId: "historical",
        fundingStatus: "declared",
        occurredAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    });
  }, 120_000);

  afterAll(async () => {
    installPrismaClient(prior as PrismaClient);
    await prisma?.$disconnect();
    await pool?.end();
    await releaseEphemeralPostgres();
    for (const [key, value] of previousEnv) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }, 30_000);

  it("opens a valid order from the server price and freezes the 1000 bps snapshot", async () => {
    const order = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "valid"));
    expect(order.status).toBe(SIMULATED_ORDER_OPEN);
    expect(order.funding).toBeNull();
    expect(order.grossUnits).toBe("10000000");
    expect(order.snapshot.protocolFeeBps).toBe(1000);
    expect(order.snapshot.protocolFeeUnits).toBe("1000000");
    expect(order.snapshot.creativePoolUnits).toBe("9000000");
    expect(order.snapshot.convenienceFeeBps).toBe(0);
    expect(order.snapshot.networkFeeExcluded).toBe(true);
    expect(order.snapshot.chainId).toBe(84532);
    expect(order.snapshot.decimals).toBe(6);
    expect(order.snapshot.assetId).toBe("USDC");
    expect(order.availableUnits).toBe("0");
    expect(order.withdrawable).toBe(false);
    const units = Object.fromEntries(order.snapshot.participants.map((row) => [row.actorRef, row.units]));
    expect(units[artist]).toBe("6300000");
    expect(units[collaborator]).toBe("2700000");
    expect(MOC_REDEMPTION_FEE_POLICY_V1.protocolFeeBps).toBe(0);
    const historical = await prisma!.economicRevenue.findUnique({ where: { id: "rev-pay001c-historical" } });
    expect(historical?.protocolFeeBps).toBe(500);
    expect(historical?.fundingStatus).toBe("declared");
  });

  it("rejects a client price, asset, decimals, and verified funding", async () => {
    expect(() => assertSimulatedMoney({ chainId: 1, assetId: "USDC", decimals: 6 })).toThrow("WRONG_CHAIN");
    expect(() => assertSimulatedMoney({ chainId: 84532, assetId: "ETH", decimals: 6 })).toThrow("ASSET_MISMATCH");
    expect(() => assertSimulatedMoney({ chainId: 84532, assetId: "USDC", decimals: 18 })).toThrow("DECIMALS_REJECTED");
    const response = await createOrderRoute(jsonRequest(cookieFor(fanToken), {
      releaseId,
      idempotencyKey: "priced",
      price: 1,
      funding: "verified",
      decimals: 18,
      currency: "ETH",
    }));
    expect(response.status).toBe(400);
    expect((await response.json()).error).toBe("CLIENT_FIELD_FORBIDDEN");
    const rows = await prisma!.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS count FROM sim_purchase_order WHERE idempotency_key = 'priced'
    `;
    expect(rows[0]?.count).toBe(0);
  });

  it("splits an odd pool with the kernel remainder and keeps the gross", async () => {
    const order = await createSimulatedPurchaseOrder(prisma!, {
      ...baseInput(fan, dustReleaseId, "dust"),
      internalServerAtomicUnits: 10_000_001n,
    });
    expect(order.snapshot.protocolFeeUnits).toBe("1000000");
    expect(order.snapshot.creativePoolUnits).toBe("9000001");
    const ranked = [artist, collaborator].sort((a, b) => a.localeCompare(b));
    const units = Object.fromEntries(order.snapshot.participants.map((row) => [row.actorRef, row.units]));
    expect(units[ranked[0]!]).toBe("4500001");
    expect(units[ranked[1]!]).toBe("4500000");
    const assigned = order.snapshot.participants.reduce((sum, row) => sum + BigInt(row.units), 0n);
    expect(assigned + BigInt(order.snapshot.protocolFeeUnits)).toBe(10_000_001n);
  });

  it("returns the same order for the same idempotency key", async () => {
    const first = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "same-key"));
    const second = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "same-key"));
    expect(second.orderId).toBe(first.orderId);
    const rows = await prisma!.$queryRaw<Array<{ count: number }>>`
      SELECT COUNT(*)::int AS count FROM sim_purchase_order WHERE idempotency_key = 'same-key'
    `;
    expect(rows[0]?.count).toBe(1);
  });

  it("expires an order before a simulated tender can be accepted", async () => {
    const order = await createSimulatedPurchaseOrder(prisma!, { ...baseInput(fan, releaseId, "expired"), ttlMs: -1 });
    await expect(submitSimulatedAttempt(prisma!, {
      env: process.env,
      orderId: order.orderId,
      actorRef: fan,
      evidenceKey: "expired-key",
      action: "accept",
      tenderUnits: 10_000_000n,
    })).rejects.toThrow("ORDER_EXPIRED");
    const fresh = await readOrderRoute(getRequest(cookieFor(fanToken)), { params: Promise.resolve({ orderId: order.orderId }) });
    expect((await fresh.json()).value.status).toBe(SIMULATED_ORDER_EXPIRED);
  });

  it("accepts one exact simulated tender and does not verify funding or settle", async () => {
    const revenuesBefore = await prisma!.economicRevenue.count();
    const order = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "accept"));
    const accepted = await submitSimulatedAttempt(prisma!, tender(order.orderId, fan, "accept-key", "accept", 10_000_000n));
    expect(accepted.state).toBe(SIMULATED_PAYMENT_ACCEPTED);
    expect(accepted.order.status).toBe(SIMULATED_ORDER_ACCEPTED);
    expect(accepted.order.funding).toBeNull();
    expect(accepted.order.availableUnits).toBe("0");
    expect(await accessDecision(prisma!, process.env, order.orderId)).toBe("SIMULATED_ACCESS_WITHHELD");
    const ledger = await simulatedLedgerSummary(prisma!, process.env, order.orderId);
    expect(ledger.entries).toBe(4);
    expect(ledger.withdrawable).toBe(false);
    const replay = await submitSimulatedAttempt(prisma!, tender(order.orderId, fan, "accept-key", "accept", 10_000_000n));
    expect(replay.reason).toBe("IDEMPOTENT");
    expect((await simulatedLedgerSummary(prisma!, process.env, order.orderId)).entries).toBe(4);
    expect(await prisma!.economicRevenue.count()).toBe(revenuesBefore);
    expect(await prisma!.economicSettlement.count()).toBe(0);
    const matched = await reconcileSimulatedOrder(prisma!, { env: process.env, orderId: order.orderId, actorRef: fan });
    expect(matched.state).toBe(SIMULATED_RECONCILIATION_MATCHED);
  });

  it("rejects underpayment, overpayment, and observation without an obligation", async () => {
    const order = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "amounts"));
    const under = await submitSimulatedAttempt(prisma!, tender(order.orderId, fan, "under", "accept", 9_999_999n));
    const over = await submitSimulatedAttempt(prisma!, tender(order.orderId, fan, "over", "accept", 10_000_001n));
    const observed = await submitSimulatedAttempt(prisma!, tender(order.orderId, fan, "observe", "observe", 10_000_000n));
    expect(under.state).toBe(SIMULATED_PAYMENT_REJECTED);
    expect(under.reason).toBe("UNDERPAID");
    expect(over.reason).toBe("OVERPAID");
    expect(observed.state).toBe(SIMULATED_PAYMENT_OBSERVED);
    expect(under.order.status).toBe(SIMULATED_ORDER_OPEN);
    expect((await simulatedLedgerSummary(prisma!, process.env, order.orderId)).entries).toBe(0);
  });

  it("refuses an evidence key that already belongs to another order", async () => {
    const first = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "replay-a"));
    const second = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "replay-b"));
    await submitSimulatedAttempt(prisma!, tender(first.orderId, fan, "shared-key", "accept", 10_000_000n));
    await expect(submitSimulatedAttempt(prisma!, tender(second.orderId, fan, "shared-key", "accept", 10_000_000n))).rejects.toThrow("EVIDENCE_REPLAY");
    expect((await simulatedLedgerSummary(prisma!, process.env, second.orderId)).entries).toBe(0);
  });

  it("rolls back a simulated acceptance when persistence fails", async () => {
    const order = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "fault"));
    await expect(submitSimulatedAttempt(prisma!, {
      ...tender(order.orderId, fan, "fault-key", "accept", 10_000_000n),
      fault: "before-commit",
    })).rejects.toThrow("PERSISTENCE_FAULT");
    const rows = await prisma!.$queryRaw<Array<{ status: string }>>`
      SELECT status FROM sim_purchase_order WHERE id = ${order.orderId}
    `;
    expect(rows[0]?.status).toBe(SIMULATED_ORDER_OPEN);
    expect((await simulatedLedgerSummary(prisma!, process.env, order.orderId)).entries).toBe(0);
  });

  it("serializes two creations that share an idempotency key", async () => {
    const url = process.env.MOC_PAY_SIMULATION_DATABASE_URL ?? "";
    const poolA = new pg.Pool({ connectionString: url, max: 1 });
    const poolB = new pg.Pool({ connectionString: url, max: 1 });
    const left = new PrismaClient({ adapter: new PrismaPg(poolA) });
    const right = new PrismaClient({ adapter: new PrismaPg(poolB) });
    try {
      const [a, b] = await Promise.all([
        createSimulatedPurchaseOrder(left, baseInput(fan, releaseId, "race-create")),
        createSimulatedPurchaseOrder(right, baseInput(fan, releaseId, "race-create")),
      ]);
      expect(a.orderId).toBe(b.orderId);
    } finally {
      await left.$disconnect();
      await right.$disconnect();
      await poolA.end();
      await poolB.end();
    }
  });

  it("forbids another actor, a revoked binding, settlement, and a disabled simulator", async () => {
    const order = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "authz"));
    const foreign = await readOrderRoute(getRequest(cookieFor(intruderToken)), { params: Promise.resolve({ orderId: order.orderId }) });
    expect(foreign.status).toBe(403);
    const revoked = await createCBindEngine(createPrismaCBindStore(prisma!)).revoke({
      authSubject: { issuer: PRIVY_ISSUER, subject: "did:privy:pay001c-revoked" },
      actorRef: revokedFan,
      profileVersion: C_BIND_PROFILE,
    });
    expect(revoked.ok).toBe(true);
    const denied = await createOrderRoute(jsonRequest(cookieFor(revokedToken), {
      releaseId,
      idempotencyKey: "revoked-order",
    }));
    expect(denied.status).toBe(401);
    const settle = await attemptRoute(jsonRequest(cookieFor(fanToken), {
      action: "settle",
      evidenceKey: "settle-key",
      atomicUnits: "10000000",
    }, order.orderId), { params: Promise.resolve({ orderId: order.orderId }) });
    expect(settle.status).toBe(403);
    expect((await settle.json()).error).toBe("SIMULATED_SETTLEMENT_FORBIDDEN");
    expect(await prisma!.economicSettlement.count()).toBe(0);
    const download = await attemptRoute(jsonRequest(cookieFor(fanToken), { action: "download" }, order.orderId), {
      params: Promise.resolve({ orderId: order.orderId }),
    });
    expect((await download.json()).value).toEqual({ access: "SIMULATED_ACCESS_WITHHELD", file: null });
    expect(() => assertSimulationPermitted({ ...ENV, NODE_ENV: "production" })).toThrow("SIMULATION_FORBIDDEN");
    expect(() => assertSimulationPermitted({ ...ENV, MOC_SETTLEMENT_ADAPTER: "base" })).toThrow("SIMULATION_FORBIDDEN");
    expect(() => assertSimulationPermitted({ ...ENV, MOC_SETTLEMENT_ADAPTER: "staging" })).toThrow("SIMULATION_FORBIDDEN");
    expect(() => assertSimulationPermitted({ ...ENV, MOC_PAY_SIMULATION: undefined })).toThrow("SIMULATION_DISABLED");
    const saved = process.env.MOC_PAY_SIMULATION;
    delete process.env.MOC_PAY_SIMULATION;
    try {
      const blocked = await createOrderRoute(jsonRequest(cookieFor(fanToken), { releaseId, idempotencyKey: "prod" }));
      expect(blocked.status).toBe(403);
    } finally {
      process.env.MOC_PAY_SIMULATION = saved;
    }
  });

  it("keeps the snapshot when the wallet and the participations change later", async () => {
    const order = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, soloReleaseId, "frozen"));
    const hash = order.snapshot.integrityHash;
    const address = "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
    await prisma!.actorWallet.create({ data: { actorRef: artist, address } });
    await prisma!.actorWallet.update({
      where: { address },
      data: { address: "0xbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb" },
    });
    await prisma!.participation.updateMany({
      where: { releaseId: soloReleaseId, actorRef: artist },
      data: { revenueSharePercent: 60 },
    });
    await prisma!.participation.create({
      data: { releaseId: soloReleaseId, displayName: "Nuevo", actorRef: collaborator, role: "performer", revenueSharePercent: 40 },
    });
    const reread = await readOrderRoute(getRequest(cookieFor(fanToken)), { params: Promise.resolve({ orderId: order.orderId }) });
    const body = await reread.json();
    expect(body.value.snapshot.integrityHash).toBe(hash);
    expect(body.value.snapshot.participants).toHaveLength(1);
    const later = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, soloReleaseId, "after-roster"));
    expect(later.snapshot.integrityHash).not.toBe(hash);
    expect(later.snapshot.participants).toHaveLength(2);
  });

  it("reports an inconsistent simulated ledger without treating it as cash", async () => {
    const order = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "recon"));
    await submitSimulatedAttempt(prisma!, tender(order.orderId, fan, "recon-key", "accept", 10_000_000n));
    await prisma!.$executeRaw`
      INSERT INTO sim_ledger_entry (
        id, order_id, account, direction, actor_ref, units, asset_id, decimals, simulation, withdrawable
      ) VALUES (
        ${`simled:${order.orderId}:extra`}, ${order.orderId}, '2100', 'credit', 'moc:actor:intruder',
        '1', 'USDC', 6, true, false
      )
    `;
    const result = await reconcileSimulatedOrder(prisma!, { env: process.env, orderId: order.orderId, actorRef: fan });
    expect(result.state).toBe(SIMULATED_RECONCILIATION_EXCEPTION);
    expect(result.detail).toBe("GROSS_MISMATCH");
  });

  it("serializes two accepts against one open order", async () => {
    const order = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "race-accept"));
    const url = process.env.MOC_PAY_SIMULATION_DATABASE_URL ?? "";
    const poolA = new pg.Pool({ connectionString: url, max: 1 });
    const poolB = new pg.Pool({ connectionString: url, max: 1 });
    const left = new PrismaClient({ adapter: new PrismaPg(poolA) });
    const right = new PrismaClient({ adapter: new PrismaPg(poolB) });
    try {
      const results = await Promise.allSettled([
        submitSimulatedAttempt(left, tender(order.orderId, fan, "race-accept-a", "accept", 10_000_000n)),
        submitSimulatedAttempt(right, tender(order.orderId, fan, "race-accept-b", "accept", 10_000_000n)),
      ]);
      const fulfilled = results.filter((result) => result.status === "fulfilled");
      const rejected = results.filter((result) => result.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((await simulatedLedgerSummary(prisma!, process.env, order.orderId)).entries).toBe(4);
    } finally {
      await left.$disconnect();
      await right.$disconnect();
      await poolA.end();
      await poolB.end();
    }
  });

  it("refuses a connection without the simulation marker", async () => {
    const bare = new pg.Pool({ connectionString: currentEphemeralPostgresUrl(), max: 1 });
    const client = new PrismaClient({ adapter: new PrismaPg(bare) });
    try {
      await expect(ensureSimulatedPaymentSchema(client, process.env)).rejects.toThrow("SIMULATION_DATABASE_FORBIDDEN");
    } finally {
      await client.$disconnect();
      await bare.end();
    }
  });

  it("refuses schema changes when another application database is present", async () => {
    const client = await pool!.connect();
    try {
      await client.query("CREATE DATABASE moc_shared");
      await expect(ensureSimulatedPaymentSchema(prisma!, process.env)).rejects.toThrow("SIMULATION_DATABASE_FORBIDDEN");
    } finally {
      await client.query("DROP DATABASE IF EXISTS moc_shared");
      client.release();
    }
  });

  it("rejects a cross-origin write and a foreign download", async () => {
    const order = await createSimulatedPurchaseOrder(prisma!, baseInput(fan, releaseId, "csrf-order"));
    const forged = new NextRequest("http://localhost/api/payments/simulation/orders", {
      method: "POST",
      headers: {
        cookie: cookieFor(fanToken),
        "content-type": "application/json",
        origin: "https://evil.example",
      },
      body: JSON.stringify({ releaseId, idempotencyKey: "csrf-write" }),
    });
    const blocked = await createOrderRoute(forged);
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).error).toBe("CSRF");
    const download = await attemptRoute(
      jsonRequest(cookieFor(intruderToken), { action: "download" }, order.orderId),
      { params: Promise.resolve({ orderId: order.orderId }) }
    );
    expect(download.status).toBe(403);
    expect((await download.json()).error).toBe("ORDER_FORBIDDEN");
  });

  it("does not call parseEther or the public checkout", () => {
    const root = path.resolve(__dirname);
    const files = fs.readdirSync(root).filter((name) => name.endsWith(".ts") && name !== "simulation.postgres.test.ts");
    const source = files.map((name) => fs.readFileSync(path.join(root, name), "utf8")).join("\n");
    expect(source).not.toContain("parseEther");
    expect(source).not.toContain("eth_sendTransaction");
    expect(source).not.toContain("executeSettlementIntent");
    expect(source).not.toContain("putAssessed");
    const modal = fs.readFileSync(path.resolve(__dirname, "../../../../components/PurchaseModal.tsx"), "utf8");
    expect(modal).not.toContain("payWithNative");
    expect(modal).toContain("checkoutUnavailable");
  });
});

function baseInput(buyerActorRef: string, releaseId: string, idempotencyKey: string) {
  return {
    env: process.env,
    buyerActorRef,
    releaseId,
    idempotencyKey,
    treasuryActorRef: TREASURY,
  };
}

function tender(orderId: string, actorRef: string, evidenceKey: string, action: "observe" | "accept" | "reject", units: bigint) {
  return { env: process.env, orderId, actorRef, evidenceKey, action, tenderUnits: units };
}

function jsonRequest(cookie: string, body: unknown, orderId?: string) {
  const url = orderId
    ? `http://localhost/api/payments/simulation/orders/${orderId}/attempt`
    : "http://localhost/api/payments/simulation/orders";
  return new NextRequest(url, {
    method: "POST",
    headers: { cookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

function getRequest(cookie: string) {
  return new NextRequest("http://localhost/api/payments/simulation/orders/id", { headers: { cookie } });
}

async function seedRelease(
  prisma: PrismaClient,
  artist: string,
  shares: Array<{ actorRef: string; percent: number; name: string }>
) {
  const work = await prisma.musicalWork.create({ data: { actorRef: artist, title: "Obra simulada" } });
  const release = await prisma.musicRelease.create({
    data: {
      workId: work.id,
      actorRef: artist,
      title: "Tema simulado",
      releaseType: "single",
      language: "es",
      primaryGenre: "rock",
      priceUsdc: 10,
      currency: "USDC",
      network: "base",
    },
  });
  for (const share of shares) {
    await prisma.participation.create({
      data: {
        releaseId: release.id,
        displayName: share.name,
        actorRef: share.actorRef,
        role: "performer",
        revenueSharePercent: share.percent,
      },
    });
  }
  return release.id;
}
