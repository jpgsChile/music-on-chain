import { createHash } from "node:crypto";
import { BASE_SEPOLIA_CHAIN_ID } from "@/lib/domain/economics/execution/base/sepoliaGuard";
import { recordRevenue } from "@/lib/domain/economics/engine";
import { money } from "@/lib/domain/economics/money";
import { currentSalesFeePolicy, MOC_PRODUCT_FEE_POLICY_V2 } from "@/lib/domain/economics/policy";
import type { DistributionRule } from "@/lib/domain/economics/types";
import {
  SIMULATED_ASSET_ID,
  SIMULATED_DECIMALS,
} from "@/lib/domain/payments/simulation/constants";

export function assertSimulatedMoney(input: { chainId: number; assetId: string; decimals: number }): void {
  if (input.chainId !== BASE_SEPOLIA_CHAIN_ID) throw new Error("WRONG_CHAIN");
  if (input.assetId !== SIMULATED_ASSET_ID) throw new Error("ASSET_MISMATCH");
  if (input.decimals !== SIMULATED_DECIMALS) throw new Error("DECIMALS_REJECTED");
}

export type SnapshotParticipant = {
  actorRef: string;
  participationId: string;
  bps: number;
  units: string;
};

export type SimulatedSnapshot = {
  policyId: string;
  policyVersion: number;
  protocolFeeBps: number;
  convenienceFeeBps: number;
  chainId: number;
  assetId: string;
  tokenContract: string | null;
  decimals: number;
  grossUnits: string;
  protocolFeeUnits: string;
  creativePoolUnits: string;
  networkFeeExcluded: true;
  treasuryActorRef: string;
  participants: SnapshotParticipant[];
  rounding: "kernel-largest-remainder-v1";
  releaseId: string;
  workId: string;
  fixedAt: string;
  integrityHash: string;
};

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b));
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

export function hashSnapshot(body: unknown): string {
  return createHash("sha256").update(canonical(body)).digest("hex");
}

/**
 * In-memory kernel preview. Nothing here is written to EconomicRevenue.
 * Current sales policy stays v2 / 1000 bps. Convenience stays 0.
 */
export function buildSimulatedSnapshot(input: {
  releaseId: string;
  workId: string;
  grossUnits: bigint;
  rule: DistributionRule;
  treasuryActorRef: string;
  tokenContract: string | null;
  fixedAt: string;
}): SimulatedSnapshot {
  if (input.grossUnits <= 0n) throw new Error("PRICE_REQUIRED");
  assertSimulatedMoney({
    chainId: BASE_SEPOLIA_CHAIN_ID,
    assetId: SIMULATED_ASSET_ID,
    decimals: SIMULATED_DECIMALS,
  });
  const policy = currentSalesFeePolicy();
  if (policy.policyId !== MOC_PRODUCT_FEE_POLICY_V2.policyId || policy.protocolFeeBps !== 1000) {
    throw new Error("POLICY_DRIFT");
  }
  if (policy.convenienceFeeBps !== 0) throw new Error("PROVIDER_FEE_FORBIDDEN");
  if (!input.treasuryActorRef.startsWith("moc:actor:")) throw new Error("TREASURY_ACTOR_INVALID");

  const assessed = recordRevenue({
    revenueId: `sim-preview:${input.releaseId}:${input.fixedAt}`,
    distributionId: `sim-dist:${input.releaseId}:${input.fixedAt}`,
    gross: money(input.grossUnits, SIMULATED_ASSET_ID, SIMULATED_DECIMALS),
    policy,
    protocolBeneficiary: input.treasuryActorRef,
    funding: "simulated",
    rule: input.rule,
    releaseId: input.releaseId,
    workId: input.workId,
    occurredAt: input.fixedAt,
  });

  if (assessed.revenue.funding !== "simulated") throw new Error("SIMULATION_FUNDING_DRIFT");
  const protocol = assessed.entitlements.find((row) => row.source.kind === "protocol");
  const creative = assessed.entitlements.filter((row) => row.source.kind !== "protocol");
  if (!protocol) throw new Error("PROTOCOL_ENTITLEMENT_MISSING");
  const creativeUnits = creative.reduce((sum, row) => sum + row.amount.units, 0n);
  if (protocol.amount.units + creativeUnits !== input.grossUnits) {
    throw new Error("GROSS_NOT_CONSERVED");
  }
  const convenience = assessed.assessment.fees.find((line) => line.kind === "convenience");
  if (!convenience || convenience.amount.units !== 0n) throw new Error("PROVIDER_FEE_FORBIDDEN");

  const participants = creative
    .map((row) => ({
      actorRef: row.actorRef,
      participationId: row.source.id ?? "",
      bps: row.shareBps,
      units: row.amount.units.toString(),
    }))
    .sort((a, b) => a.actorRef.localeCompare(b.actorRef));

  const draft = {
    policyId: policy.policyId,
    policyVersion: policy.version,
    protocolFeeBps: policy.protocolFeeBps,
    convenienceFeeBps: 0 as const,
    chainId: BASE_SEPOLIA_CHAIN_ID,
    assetId: SIMULATED_ASSET_ID,
    tokenContract: input.tokenContract,
    decimals: SIMULATED_DECIMALS,
    grossUnits: input.grossUnits.toString(),
    protocolFeeUnits: protocol.amount.units.toString(),
    creativePoolUnits: creativeUnits.toString(),
    networkFeeExcluded: true as const,
    treasuryActorRef: input.treasuryActorRef,
    participants,
    rounding: "kernel-largest-remainder-v1" as const,
    releaseId: input.releaseId,
    workId: input.workId,
    fixedAt: input.fixedAt,
  };
  return { ...draft, integrityHash: hashSnapshot(draft) };
}
