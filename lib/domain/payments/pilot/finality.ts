import type { Hex } from "viem";

export type SimulatedHeader = {
  number: bigint;
  hash: Hex;
  parentHash: Hex;
};

export type SimulatedFinalitySource = {
  operatorId: string;
  chainId: number;
  headers: readonly SimulatedHeader[];
  finalizedHash: Hex | null;
};

export type SimulatedFinality = {
  status: "FINALITY_CONFIRMED" | "FINALITY_PENDING" | "FINALITY_CONFLICT";
  reason: string;
  scope: "LOCAL_SIMULATION_NOT_BASE_SEPOLIA";
};

/**
 * Two-source ancestry check for a local simulation.
 * This is not Base Sepolia finality and not an L1 guarantee.
 */
export function evaluateSimulatedFinality(input: {
  chainId: number;
  observedHash: Hex;
  sourceA: SimulatedFinalitySource;
  sourceB: SimulatedFinalitySource;
  maxSteps?: number;
}): SimulatedFinality {
  const scope = "LOCAL_SIMULATION_NOT_BASE_SEPOLIA" as const;
  if (input.sourceA.operatorId === input.sourceB.operatorId) {
    return { status: "FINALITY_CONFLICT", reason: "SAME_OPERATOR", scope };
  }
  if (input.sourceA.chainId !== input.chainId || input.sourceB.chainId !== input.chainId) {
    return { status: "FINALITY_CONFLICT", reason: "RPC_CHAIN_DISAGREEMENT", scope };
  }
  const walkA = walk(input.sourceA, input.observedHash, input.maxSteps ?? 64);
  const walkB = walk(input.sourceB, input.observedHash, input.maxSteps ?? 64);
  if (walkA === "MISSING" || walkB === "MISSING") {
    return { status: "FINALITY_PENDING", reason: "FINALITY_PENDING", scope };
  }
  if (walkA === "BROKEN" || walkB === "BROKEN") {
    return { status: "FINALITY_CONFLICT", reason: "REORG", scope };
  }
  if (walkA === "NOT_ANCESTOR" || walkB === "NOT_ANCESTOR") {
    return { status: "FINALITY_PENDING", reason: "FINALITY_PENDING", scope };
  }
  return { status: "FINALITY_CONFIRMED", reason: "SIMULATED_ANCESTRY", scope };
}

function walk(
  source: SimulatedFinalitySource,
  observedHash: Hex,
  maxSteps: number,
): "OK" | "MISSING" | "BROKEN" | "NOT_ANCESTOR" {
  if (!source.finalizedHash) return "MISSING";
  const byHash = new Map(source.headers.map((row) => [row.hash.toLowerCase(), row]));
  const observed = byHash.get(observedHash.toLowerCase());
  const tip = byHash.get(source.finalizedHash.toLowerCase());
  if (!observed || !tip) return "MISSING";
  if (tip.number < observed.number) return "NOT_ANCESTOR";
  let cursor: SimulatedHeader | undefined = tip;
  for (let step = 0; step <= maxSteps && cursor; step += 1) {
    if (cursor.hash.toLowerCase() === observed.hash.toLowerCase()) return "OK";
    if (cursor.number <= observed.number) return "BROKEN";
    const parent = byHash.get(cursor.parentHash.toLowerCase());
    if (!parent) return "MISSING";
    if (parent.number !== cursor.number - 1n) return "BROKEN";
    cursor = parent;
  }
  return "NOT_ANCESTOR";
}
