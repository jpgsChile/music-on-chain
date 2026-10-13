import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import {
  MOC_PRODUCT_FEE_POLICY_V1,
  MOC_PRODUCT_FEE_POLICY_V2,
  MOC_REDEMPTION_FEE_POLICY_V1,
  applyExecutionReceipt,
  createExecutionRequest,
  createMemoryEconomicsStore,
  createMemoryExecutionStore,
  createMockSettlementExecutionAdapter,
  createPrismaEconomicsStore,
  createSettlementIntent,
  currentSalesFeePolicy,
  executeSettlementIntent,
  money,
  openSettlementIntent,
  percentToBps,
  priceToMinorUnits,
  recordRevenue,
  recordRevenueOnce,
  type DistributionRule,
} from "@/lib/domain/economics";
import { assertUsdcIdentity } from "@/lib/domain/economics/assetIdentity";
import { settlementAdapterMode } from "@/lib/domain/economics/execution/base/env";
import type { SettlementExecutionAdapter } from "@/lib/domain/economics/execution/types";
import { requireExistingTreasuryActor } from "@/lib/domain/economics/treasury";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";

const ARTIST = "moc:actor:aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa";
const COLLAB = "moc:actor:bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb";
const THIRD = "moc:actor:cccccccc-cccc-cccc-cccc-cccccccccccc";
const TREASURY = "moc:actor:moc-treasury";
const TIME = "2026-10-12T12:00:00.000Z";
const SCALE = 6;

function solo(actor = ARTIST): DistributionRule {
  return { ruleId: "solo", shares: [{ actorRef: actor, bps: 10_000, source: { kind: "rule" } }] };
}

function usd(dollars: number) {
  return money(priceToMinorUnits(dollars, SCALE), "USDC", SCALE);
}

describe("economic integrity", () => {
  it("keeps redemption at 0 bps and sales v2 at 1000 bps", () => {
    expect(MOC_REDEMPTION_FEE_POLICY_V1.protocolFeeBps).toBe(0);
    expect(MOC_PRODUCT_FEE_POLICY_V1.protocolFeeBps).toBe(500);
    expect(currentSalesFeePolicy()).toEqual(MOC_PRODUCT_FEE_POLICY_V2);
    expect(MOC_PRODUCT_FEE_POLICY_V2.protocolFeeBps).toBe(1000);
  });

  it("splits US$1, US$3, US$5, US$10 and US$20 in minor units", () => {
    for (const dollars of [1, 3, 5, 10, 20]) {
      const assessed = recordRevenue({
        revenueId: `rev-ticket-${dollars}`,
        distributionId: `dist-ticket-${dollars}`,
        gross: usd(dollars),
        policy: MOC_PRODUCT_FEE_POLICY_V2,
        protocolBeneficiary: TREASURY,
        rule: solo(),
        occurredAt: TIME,
      });
      const protocol = assessed.entitlements.find((row) => row.source.kind === "protocol");
      const creative = assessed.entitlements.filter((row) => row.source.kind !== "protocol");
      const gross = assessed.revenue.gross.units;
      expect(protocol?.amount.units).toBe((gross * 1000n) / 10_000n);
      expect(creative.reduce((sum, row) => sum + row.amount.units, 0n)).toBe(assessed.assessment.netDistributable.units);
      expect((protocol?.amount.units ?? 0n) + assessed.assessment.netDistributable.units).toBe(gross);
      expect(creative.reduce((sum, row) => sum + row.shareBps, 0)).toBe(10_000);
    }
  });

  it("assigns rounding remainder without putting MOC in the creative shares", () => {
    const assessed = recordRevenue({
      revenueId: "rev-remainder",
      distributionId: "dist-remainder",
      gross: money(10n, "USDC", SCALE),
      policy: MOC_PRODUCT_FEE_POLICY_V2,
      protocolBeneficiary: TREASURY,
      rule: {
        ruleId: "trio",
        shares: [
          { actorRef: ARTIST, bps: 3334, source: { kind: "participation", id: "a" } },
          { actorRef: COLLAB, bps: 3333, source: { kind: "participation", id: "b" } },
          { actorRef: THIRD, bps: 3333, source: { kind: "participation", id: "c" } },
        ],
      },
      occurredAt: TIME,
    });
    const creative = assessed.entitlements.filter((row) => row.source.kind !== "protocol");
    const protocol = assessed.entitlements.find((row) => row.source.kind === "protocol");
    expect(creative.reduce((sum, row) => sum + row.shareBps, 0)).toBe(10_000);
    expect(creative.reduce((sum, row) => sum + row.amount.units, 0n) + (protocol?.amount.units ?? 0n)).toBe(10n);
    expect(protocol?.amount.units).toBe(1n);
    expect(creative.map((row) => row.actorRef)).not.toContain(TREASURY);
    expect(() =>
      recordRevenue({
        revenueId: "rev-moc-share",
        distributionId: "dist-moc-share",
        gross: money(10_000n, "USDC", SCALE),
        policy: MOC_PRODUCT_FEE_POLICY_V2,
        protocolBeneficiary: TREASURY,
        rule: solo(TREASURY),
        occurredAt: TIME,
      })
    ).toThrow("PROTOCOL_BENEFICIARY_NOT_COLLABORATOR");
  });

  it("returns the historical assessment when the same sale is retried under v2", async () => {
    const store = createMemoryEconomicsStore();
    const first = await recordRevenueOnce(store, {
      revenueId: "rev-historic",
      distributionId: "dist-historic",
      gross: money(1_000_000n, "USDC", SCALE),
      policy: MOC_PRODUCT_FEE_POLICY_V1,
      protocolBeneficiary: TREASURY,
      rule: solo(),
      funding: "declared",
      occurredAt: TIME,
    });
    const replay = await recordRevenueOnce(store, {
      revenueId: "rev-historic",
      distributionId: "dist-other",
      gross: money(9_000_000n, "USDC", SCALE),
      policy: MOC_PRODUCT_FEE_POLICY_V2,
      protocolBeneficiary: TREASURY,
      rule: solo(),
      funding: "verified",
      occurredAt: TIME,
    });
    expect(replay.assessment.policy.protocolFeeBps).toBe(500);
    expect(replay.revenue.gross.units).toBe(1_000_000n);
    expect(replay.revenue.funding).toBe("declared");
    expect(replay.entitlements.map((row) => row.entitlementId)).toEqual(
      first.entitlements.map((row) => row.entitlementId)
    );
    expect(await store.listRevenues()).toHaveLength(1);
  });

  it("blocks a new commission when the treasury actor is missing or invalid and writes nothing", async () => {
    const store = createMemoryEconomicsStore();
    await expect(requireExistingTreasuryActor({}, async () => true)).rejects.toThrow(
      "TREASURY_ACTOR_UNCONFIGURED"
    );
    await expect(
      requireExistingTreasuryActor({ MOC_TREASURY_ACTOR_REF: "0x1111111111111111111111111111111111111111" }, async () => true)
    ).rejects.toThrow("WALLET_IS_NOT_BENEFICIARY");
    await expect(
      requireExistingTreasuryActor({ MOC_TREASURY_ACTOR_REF: TREASURY }, async () => false)
    ).rejects.toThrow("TREASURY_ACTOR_NOT_FOUND");
    await expect(
      recordRevenueOnce(store, {
        revenueId: "rev-no-treasury",
        distributionId: "dist-no-treasury",
        gross: usd(1),
        policy: MOC_PRODUCT_FEE_POLICY_V2,
        rule: solo(),
        occurredAt: TIME,
      })
    ).rejects.toThrow("TREASURY_ACTOR_REQUIRED");
    expect(await store.listRevenues()).toHaveLength(0);
  });

  it("does not let a mock receipt settle a real entitlement", async () => {
    const economics = createMemoryEconomicsStore();
    const execution = createMemoryExecutionStore();
    const assessed = await recordRevenueOnce(economics, {
      revenueId: "rev-mock",
      distributionId: "dist-mock",
      gross: usd(5),
      policy: MOC_PRODUCT_FEE_POLICY_V2,
      protocolBeneficiary: TREASURY,
      rule: solo(),
      funding: "verified",
      occurredAt: TIME,
    });
    const entitlement = assessed.entitlements.find((row) => row.source.kind !== "protocol")!;
    const intent = await openSettlementIntent(economics, execution, {
      entitlementId: entitlement.entitlementId,
      actorRef: ARTIST,
      occurredAt: TIME,
    });
    const result = await executeSettlementIntent({
      economics,
      execution,
      adapter: createMockSettlementExecutionAdapter(),
      intentRef: intent.intentRef,
      actorRef: ARTIST,
      occurredAt: TIME,
    });
    expect(result.receipt.metadata?.simulated).toBe(true);
    expect(result.settlement).toBeUndefined();
    expect(result.payment).toBeUndefined();
    expect((await economics.getEntitlement(entitlement.entitlementId))?.status).toBe("accrued");
    expect(await economics.hasSettlementFor(entitlement.entitlementId)).toBe(false);
  });

  it("refuses real settlement of declared income and unknown adapter configuration", async () => {
    expect(() => settlementAdapterMode({})).toThrow("SETTLEMENT_ADAPTER_UNCONFIGURED");
    expect(() => settlementAdapterMode({ MOC_SETTLEMENT_ADAPTER: "prod" })).toThrow(
      "UNKNOWN_SETTLEMENT_ADAPTER"
    );
    expect(() =>
      settlementAdapterMode({ MOC_SETTLEMENT_ADAPTER: "mock", NODE_ENV: "production" })
    ).toThrow("MOCK_SETTLEMENT_FORBIDDEN");

    const economics = createMemoryEconomicsStore();
    const execution = createMemoryExecutionStore();
    const assessed = await recordRevenueOnce(economics, {
      revenueId: "rev-declared",
      distributionId: "dist-declared",
      gross: usd(10),
      policy: MOC_PRODUCT_FEE_POLICY_V2,
      protocolBeneficiary: TREASURY,
      rule: solo(),
      funding: "declared",
      occurredAt: TIME,
    });
    const entitlement = assessed.entitlements[0];
    const intent = await openSettlementIntent(economics, execution, {
      entitlementId: entitlement.entitlementId,
      actorRef: entitlement.actorRef,
      occurredAt: TIME,
    });
    let executes = 0;
    const adapter: SettlementExecutionAdapter = {
      kind: "base",
      async execute() {
        executes += 1;
        throw new Error("SHOULD_NOT_EXECUTE");
      },
    } as SettlementExecutionAdapter;
    await expect(
      executeSettlementIntent({
        economics,
        execution,
        adapter,
        intentRef: intent.intentRef,
        actorRef: entitlement.actorRef,
        destinationCapability: "0x2222222222222222222222222222222222222222",
        executionMode: "on-chain",
        occurredAt: TIME,
      })
    ).rejects.toThrow("DECLARED_REVENUE_NOT_SETTLEABLE");
    expect(executes).toBe(0);
    expect((await economics.getEntitlement(entitlement.entitlementId))?.status).toBe("accrued");
  });

  it("does not confirm a real receipt whose evidence does not match, and does not pay twice", async () => {
    const economics = createMemoryEconomicsStore();
    const execution = createMemoryExecutionStore();
    const assessed = await recordRevenueOnce(economics, {
      revenueId: "rev-evidence",
      distributionId: "dist-evidence",
      gross: usd(1),
      policy: MOC_PRODUCT_FEE_POLICY_V2,
      protocolBeneficiary: TREASURY,
      rule: solo(),
      funding: "verified",
      occurredAt: TIME,
    });
    const entitlement = assessed.entitlements.find((row) => row.actorRef === ARTIST)!;
    const intent = await openSettlementIntent(economics, execution, {
      entitlementId: entitlement.entitlementId,
      actorRef: ARTIST,
      occurredAt: TIME,
    });
    const destination = "0x3333333333333333333333333333333333333333";
    const issuer = "0x4444444444444444444444444444444444444444";
    let executes = 0;
    const adapter: SettlementExecutionAdapter = {
      kind: "base",
      async execute(request) {
        executes += 1;
        return {
          status: "CONFIRMED" as const,
          requestRef: request.requestRef,
          intentRef: request.intentRef,
          occurredAt: TIME,
          externalRef: "0xabc",
          metadata: {
            adapter: "base",
            onChain: true,
            simulated: false,
            chainId: 84532,
            contractAddress: "0x5555555555555555555555555555555555555555",
            usdcAddress: issuer,
            beneficiary: destination,
            asset: issuer,
            amount: "1",
          },
        };
      },
      async reconcile(input) {
        return {
          status: "UNKNOWN" as const,
          requestRef: input.request.requestRef,
          intentRef: input.request.intentRef,
          occurredAt: TIME,
          externalRef: input.previous.externalRef,
          metadata: input.previous.metadata,
        };
      },
    } as SettlementExecutionAdapter;
    const first = await executeSettlementIntent({
      economics,
      execution,
      adapter,
      intentRef: intent.intentRef,
      actorRef: ARTIST,
      destinationCapability: destination,
      executionMode: "on-chain",
      occurredAt: TIME,
    });
    expect(first.receipt.status).toBe("UNKNOWN");
    expect(first.receipt.metadata?.evidence).toBe("WRONG_AMOUNT");
    expect(first.settlement).toBeUndefined();
    expect((await economics.getEntitlement(entitlement.entitlementId))?.status).toBe("accrued");
    const second = await executeSettlementIntent({
      economics,
      execution,
      adapter,
      intentRef: intent.intentRef,
      actorRef: ARTIST,
      destinationCapability: destination,
      executionMode: "on-chain",
      occurredAt: TIME,
    });
    expect(executes).toBe(1);
    expect(second.receipt.status).not.toBe("CONFIRMED");
    expect(await economics.hasSettlementFor(entitlement.entitlementId)).toBe(false);
  });

  it("does not execute a second payment while the previous result is unknown", async () => {
    const economics = createMemoryEconomicsStore();
    const execution = createMemoryExecutionStore();
    await recordRevenueOnce(economics, {
      revenueId: "rev-unknown",
      distributionId: "dist-unknown",
      gross: usd(1),
      policy: { ...MOC_PRODUCT_FEE_POLICY_V2, protocolFeeBps: 0, convenienceFeeBps: 0 },
      rule: solo(),
      funding: "verified",
      occurredAt: TIME,
    });
    const entitlement = (await economics.listEntitlements(ARTIST))[0];
    const intent = await openSettlementIntent(economics, execution, {
      entitlementId: entitlement.entitlementId,
      actorRef: ARTIST,
      occurredAt: TIME,
    });
    let executes = 0;
    const adapter: SettlementExecutionAdapter = {
      async execute(request) {
        executes += 1;
        return {
          status: "UNKNOWN",
          requestRef: request.requestRef,
          intentRef: request.intentRef,
          occurredAt: TIME,
          metadata: { adapter: "base", onChain: true, simulated: false },
        };
      },
    };
    await executeSettlementIntent({
      economics,
      execution,
      adapter,
      intentRef: intent.intentRef,
      actorRef: ARTIST,
      occurredAt: TIME,
    });
    await executeSettlementIntent({
      economics,
      execution,
      adapter,
      intentRef: intent.intentRef,
      actorRef: ARTIST,
      occurredAt: TIME,
    });
    expect(executes).toBe(1);
    expect((await economics.getEntitlement(entitlement.entitlementId))?.status).toBe("accrued");
  });

  it("rejects inexact float conversion into the kernel", () => {
    expect(percentToBps(80)).toBe(8000);
    expect(() => percentToBps(33.333)).toThrow("SHARE_PRECISION_LOSS");
    expect(priceToMinorUnits(1, 6)).toBe(1_000_000n);
    expect(() => priceToMinorUnits(1.23456789, 6)).toThrow("PRICE_PRECISION_LOSS");
  });

  it("identifies USDC by network and issuer", () => {
    expect(() => assertUsdcIdentity({ code: "USDC", network: "base", issuer: "" })).toThrow(
      "ASSET_ISSUER_REQUIRED"
    );
    expect(() =>
      assertUsdcIdentity({
        code: "USDC",
        network: "base",
        issuer: "0x4444444444444444444444444444444444444444",
      })
    ).not.toThrow();
  });

  it("does not settle from a confirmed receipt that lacks execution evidence", async () => {
    const economics = createMemoryEconomicsStore();
    const execution = createMemoryExecutionStore();
    const assessed = await recordRevenueOnce(economics, {
      revenueId: "rev-direct",
      distributionId: "dist-direct",
      gross: usd(1),
      policy: MOC_PRODUCT_FEE_POLICY_V2,
      protocolBeneficiary: TREASURY,
      rule: solo(),
      funding: "verified",
      occurredAt: TIME,
    });
    const entitlement = assessed.entitlements.find((row) => row.actorRef === ARTIST)!;
    const intent = createSettlementIntent({ intentRef: "intent-direct", entitlement, occurredAt: TIME });
    const request = createExecutionRequest({
      requestRef: "req-direct",
      intent,
      destinationCapability: "0x3333333333333333333333333333333333333333",
      executionMode: "on-chain",
      occurredAt: TIME,
    });
    const result = await applyExecutionReceipt({
      economics,
      execution,
      intent,
      request,
      entitlement,
      previousLifecycle: "pending",
      receipt: {
        receiptRef: "rcpt-direct",
        intentRef: intent.intentRef,
        requestRef: request.requestRef,
        executionMode: "on-chain",
        status: "CONFIRMED",
        occurredAt: TIME,
        metadata: { adapter: "base", onChain: true, simulated: false },
      },
    });
    expect(result.receipt.status).toBe("UNKNOWN");
    expect(result.payment).toBeUndefined();
    expect((await economics.getEntitlement(entitlement.entitlementId))?.status).toBe("accrued");
  });
});

describe("economic integrity persistence", { timeout: 20_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
  });

  it("does not create a second commission when two accruals race", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const store = createPrismaEconomicsStore(client);
    const input = {
      revenueId: "rev-race",
      distributionId: "dist-race",
      gross: usd(20),
      policy: MOC_PRODUCT_FEE_POLICY_V2,
      protocolBeneficiary: TREASURY,
      rule: solo(),
      funding: "declared" as const,
      occurredAt: TIME,
    };
    const [left, right] = await Promise.all([recordRevenueOnce(store, input), recordRevenueOnce(store, input)]);
    expect(left.revenue.revenueId).toBe(right.revenue.revenueId);
    expect(left.assessment.policy.protocolFeeBps).toBe(1000);
    const rows = await client.economicRevenue.findMany({ where: { id: "rev-race" } });
    const entitlements = await client.economicEntitlement.findMany({ where: { revenueId: "rev-race" } });
    expect(rows).toHaveLength(1);
    expect(entitlements.filter((row) => row.sourceKind === "protocol")).toHaveLength(1);
    expect(rows[0]?.fundingStatus).toBe("declared");
    expect(rows[0]?.protocolFeeUnits).toBe(entitlements.find((row) => row.sourceKind === "protocol")?.units);
  });
});
