import type { ActorRef } from "../types";
import type { AssessedRevenue, EconomicEntitlement, PaymentRecord, Revenue, SettlementRecord } from "./types";
import { recordRevenue, reverseEntitlement, settleEntitlementOnce } from "./engine";
import type { ProtocolFeePolicy } from "./policy";
import type { DistributionRule, Sale } from "./types";
import type { Money } from "./money";

export type EconomicsStore = {
  hasRevenue(revenueId: string): Promise<boolean>;
  putAssessed(assessed: AssessedRevenue): Promise<void>;
  getRevenue(revenueId: string): Promise<AssessedRevenue | null>;
  listEntitlements(actorRef: ActorRef): Promise<EconomicEntitlement[]>;
  getEntitlement(entitlementId: string): Promise<EconomicEntitlement | null>;
  putEntitlement(entitlement: EconomicEntitlement): Promise<void>;
  markRevenueReversed(revenueId: string): Promise<void>;
  hasSettlementFor(entitlementId: string): Promise<boolean>;
  putSettlement(settlement: SettlementRecord, payment: PaymentRecord): Promise<void>;
  listRevenues(): Promise<AssessedRevenue[]>;
};

export function createMemoryEconomicsStore(seed?: AssessedRevenue[]): EconomicsStore {
  const revenues = new Map<string, AssessedRevenue>();
  const entitlements = new Map<string, EconomicEntitlement>();
  const settlements = new Map<string, SettlementRecord>();
  const payments = new Map<string, PaymentRecord>();

  function ingest(assessed: AssessedRevenue) {
    revenues.set(assessed.revenue.revenueId, assessed);
    for (const entitlement of assessed.entitlements) {
      entitlements.set(entitlement.entitlementId, entitlement);
    }
  }

  for (const item of seed ?? []) ingest(item);

  return {
    async hasRevenue(revenueId) {
      return revenues.has(revenueId);
    },
    async putAssessed(assessed) {
      if (revenues.has(assessed.revenue.revenueId)) {
        const error = new Error("DUPLICATE_REVENUE");
        (error as Error & { code?: string }).code = "P2002";
        throw error;
      }
      ingest(assessed);
    },
    async getRevenue(revenueId) {
      return revenues.get(revenueId) ?? null;
    },
    async listEntitlements(actorRef) {
      return [...entitlements.values()].filter((row) => row.actorRef === actorRef);
    },
    async getEntitlement(entitlementId) {
      return entitlements.get(entitlementId) ?? null;
    },
    async putEntitlement(entitlement) {
      entitlements.set(entitlement.entitlementId, entitlement);
      const assessed = revenues.get(entitlement.revenueId);
      if (assessed) {
        assessed.entitlements = assessed.entitlements.map((row) =>
          row.entitlementId === entitlement.entitlementId ? entitlement : row
        );
      }
    },
    async markRevenueReversed(revenueId) {
      const assessed = revenues.get(revenueId);
      if (!assessed) throw new Error("REVENUE_NOT_FOUND");
      assessed.revenue = { ...assessed.revenue, status: "reversed" };
    },
    async hasSettlementFor(entitlementId) {
      for (const settlement of settlements.values()) {
        if (settlement.entitlementId === entitlementId && settlement.status === "completed") {
          return true;
        }
      }
      return false;
    },
    async putSettlement(settlement, payment) {
      settlements.set(settlement.settlementId, settlement);
      payments.set(payment.paymentId, payment);
    },
    async listRevenues() {
      return [...revenues.values()];
    },
  };
}

export async function recordRevenueOnce(
  store: EconomicsStore,
  input: {
    revenueId: string;
    distributionId: string;
    gross: Money;
    policy: ProtocolFeePolicy;
    rule: DistributionRule;
    occurredAt?: string;
    sale?: Sale;
    origin?: Revenue["origin"];
    workId?: string;
    releaseId?: string;
    protocolBeneficiary?: string;
    funding?: Revenue["funding"];
  }
): Promise<AssessedRevenue> {
  const existing = await store.getRevenue(input.revenueId);
  if (existing) return existing;
  const assessed = recordRevenue(input);
  try {
    await store.putAssessed(assessed);
  } catch (error) {
    if (isUniqueViolation(error)) {
      const raced = await store.getRevenue(input.revenueId);
      if (raced) return raced;
    }
    throw error;
  }
  return assessed;
}

function isUniqueViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") return false;
  const code = (error as { code?: string }).code;
  return code === "P2002";
}

export async function settleOnce(
  store: EconomicsStore,
  input: {
    entitlementId: string;
    settlementId: string;
    actorRef: ActorRef;
    executionLayer?: SettlementRecord["executionLayer"];
    destinationWallet?: string | null;
    occurredAt?: string;
  }
): Promise<{ entitlement: EconomicEntitlement; settlement: SettlementRecord; payment: PaymentRecord }> {
  const entitlement = await store.getEntitlement(input.entitlementId);
  if (!entitlement) throw new Error("ENTITLEMENT_NOT_FOUND");
  if (entitlement.actorRef !== input.actorRef) throw new Error("NOT_BENEFICIARY");
  if (await store.hasSettlementFor(entitlement.entitlementId)) {
    throw new Error("ENTITLEMENT_ALREADY_SETTLED");
  }
  const result = settleEntitlementOnce(
    entitlement,
    input.settlementId,
    input.executionLayer ?? "unspecified",
    input.destinationWallet,
    input.occurredAt
  );
  await store.putEntitlement(result.entitlement);
  await store.putSettlement(result.settlement, result.payment);
  return result;
}

export async function reverseKernelEntitlement(
  store: EconomicsStore,
  entitlementId: string
): Promise<EconomicEntitlement> {
  const entitlement = await store.getEntitlement(entitlementId);
  if (!entitlement) throw new Error("ENTITLEMENT_NOT_FOUND");
  const assessed = await store.getRevenue(entitlement.revenueId);
  if (!assessed) throw new Error("REVENUE_NOT_FOUND");
  if (assessed.revenue.origin.kind === "redemption") {
    throw new Error("REDEMPTION_REVENUE_REQUIRES_CANONICAL_REVERSAL");
  }
  const reversed = reverseEntitlement(entitlement);
  await store.putEntitlement(reversed);
  return reversed;
}
