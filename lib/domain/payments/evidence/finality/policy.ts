import type { Hex } from "viem";
import { AUTHORIZED_CHAIN_ID, EVIDENCE_VERIFIER_VERSION, type FinalityStatus } from "../types";
import { PaymentRpcError, type PaymentRpcPort, type RetrievedBlockHeader } from "../rpc/port";

export type BaseSepoliaFinalityInput = {
  observedBlockNumber: bigint;
  observedBlockHash: Hex;
  sourceA: PaymentRpcPort;
  sourceB: PaymentRpcPort;
  expectedChainId?: number;
  /** Cap parent walks to avoid unbounded mock traversal. */
  maxAncestrySteps?: number;
};

export type BaseSepoliaFinalityResult = {
  status: FinalityStatus;
  reasonCode: string;
  observedBlockHash: Hex;
  observedBlockNumber: bigint;
  verifierVersion: string;
  stage: "RETRIEVED" | "AUTHENTICATED" | "FINALIZED" | "REJECTED";
  ancestryDepth?: number;
};

const DEFAULT_MAX_STEPS = 256;

/**
 * Base Sepolia finality policy over two independent RPC operators.
 * Height alone is never sufficient: purchase block identity and parentHash
 * ancestry to the finalized tip must be verified on both sources.
 * finalized ≠ absolute L1 irreversibility.
 */
export async function evaluateBaseSepoliaFinality(
  input: BaseSepoliaFinalityInput,
): Promise<BaseSepoliaFinalityResult> {
  const expectedChainId = input.expectedChainId ?? AUTHORIZED_CHAIN_ID;
  const maxSteps = input.maxAncestrySteps ?? DEFAULT_MAX_STEPS;
  const base = {
    observedBlockHash: input.observedBlockHash,
    observedBlockNumber: input.observedBlockNumber,
    verifierVersion: EVIDENCE_VERIFIER_VERSION,
  };

  if (input.sourceA.operator.operatorId === input.sourceB.operator.operatorId) {
    return {
      ...base,
      status: "FINALITY_CONFLICT",
      reasonCode: "SAME_OPERATOR",
      stage: "REJECTED",
    };
  }

  try {
    const [chainA, chainB] = await Promise.all([
      input.sourceA.getChainId(),
      input.sourceB.getChainId(),
    ]);
    if (chainA !== expectedChainId || chainB !== expectedChainId) {
      return {
        ...base,
        status: "FINALITY_CONFLICT",
        reasonCode: "WRONG_CHAIN",
        stage: "REJECTED",
      };
    }

    const [headerA, headerB, tipA, tipB] = await Promise.all([
      input.sourceA.getBlockHeaderByHash(input.observedBlockHash),
      input.sourceB.getBlockHeaderByHash(input.observedBlockHash),
      input.sourceA.getFinalizedBlock(),
      input.sourceB.getFinalizedBlock(),
    ]);

    if (!headerA || !headerB) {
      return {
        ...base,
        status: "FINALITY_PENDING",
        reasonCode: "BLOCK_HEADER_UNAVAILABLE",
        stage: "RETRIEVED",
      };
    }

    if (headerA.number !== input.observedBlockNumber || headerB.number !== input.observedBlockNumber) {
      return {
        ...base,
        status: "FINALITY_CONFLICT",
        reasonCode: "HASH_HEIGHT_MISMATCH",
        stage: "REJECTED",
      };
    }

    if (
      headerA.hash.toLowerCase() !== input.observedBlockHash.toLowerCase() ||
      headerB.hash.toLowerCase() !== input.observedBlockHash.toLowerCase()
    ) {
      return {
        ...base,
        status: "FINALITY_CONFLICT",
        reasonCode: "OBSERVED_HASH_DISAGREES_WITH_HEADER",
        stage: "REJECTED",
      };
    }

    if (
      headerA.hash.toLowerCase() !== headerB.hash.toLowerCase() ||
      headerA.parentHash.toLowerCase() !== headerB.parentHash.toLowerCase()
    ) {
      return {
        ...base,
        status: "FINALITY_CONFLICT",
        reasonCode: "SOURCES_DISAGREE",
        stage: "REJECTED",
      };
    }

    // Cross-check number lookup: correct height with wrong hash must fail.
    const [byNumberA, byNumberB] = await Promise.all([
      input.sourceA.getBlockHeader(input.observedBlockNumber),
      input.sourceB.getBlockHeader(input.observedBlockNumber),
    ]);
    if (
      !byNumberA ||
      !byNumberB ||
      byNumberA.hash.toLowerCase() !== input.observedBlockHash.toLowerCase() ||
      byNumberB.hash.toLowerCase() !== input.observedBlockHash.toLowerCase()
    ) {
      return {
        ...base,
        status: "FINALITY_CONFLICT",
        reasonCode: "HEIGHT_HASH_INCONSISTENT",
        stage: "REJECTED",
      };
    }

    if (!tipA || !tipB) {
      return {
        ...base,
        status: "FINALITY_PENDING",
        reasonCode: "FINALIZED_UNAVAILABLE",
        stage: "AUTHENTICATED",
      };
    }

    if (tipA.hash.toLowerCase() !== tipB.hash.toLowerCase() || tipA.number !== tipB.number) {
      return {
        ...base,
        status: "FINALITY_CONFLICT",
        reasonCode: "FINALIZED_TIP_DISAGREES",
        stage: "REJECTED",
      };
    }

    if (input.observedBlockNumber > tipA.number) {
      return {
        ...base,
        status: "FINALITY_PENDING",
        reasonCode: "BLOCK_AFTER_FINALIZED_TIP",
        stage: "AUTHENTICATED",
      };
    }

    const walkA = await walkAncestryToPurchase({
      port: input.sourceA,
      tip: tipA,
      purchaseHash: input.observedBlockHash,
      purchaseNumber: input.observedBlockNumber,
      maxSteps,
    });
    const walkB = await walkAncestryToPurchase({
      port: input.sourceB,
      tip: tipB,
      purchaseHash: input.observedBlockHash,
      purchaseNumber: input.observedBlockNumber,
      maxSteps,
    });

    if (walkA.status !== "FOUND" || walkB.status !== "FOUND") {
      const reason =
        walkA.status === "ORPHAN" || walkB.status === "ORPHAN"
          ? "ORPHAN_BLOCK"
          : walkA.status === "EXHAUSTED" || walkB.status === "EXHAUSTED"
            ? "ANCESTRY_INSUFFICIENT"
            : "ANCESTRY_BROKEN";
      return {
        ...base,
        status: reason === "ORPHAN_BLOCK" ? "FINALITY_CONFLICT" : "FINALITY_PENDING",
        reasonCode: reason,
        stage: reason === "ORPHAN_BLOCK" ? "REJECTED" : "AUTHENTICATED",
        ancestryDepth: Math.max(walkA.depth, walkB.depth),
      };
    }

    if (walkA.depth !== walkB.depth) {
      return {
        ...base,
        status: "FINALITY_CONFLICT",
        reasonCode: "ANCESTRY_DEPTH_DISAGREES",
        stage: "REJECTED",
        ancestryDepth: walkA.depth,
      };
    }

    return {
      ...base,
      status: "FINALITY_CONFIRMED",
      reasonCode: "ANCESTRY_VERIFIED",
      stage: "FINALIZED",
      ancestryDepth: walkA.depth,
    };
  } catch (error) {
    if (error instanceof PaymentRpcError) {
      if (error.className === "PROVIDER_UNAVAILABLE" || error.className === "TIMEOUT") {
        return {
          ...base,
          status: "FINALITY_PENDING",
          reasonCode: error.className,
          stage: "RETRIEVED",
        };
      }
      return {
        ...base,
        status: "FINALITY_CONFLICT",
        reasonCode: error.className,
        stage: "REJECTED",
      };
    }
    throw error;
  }
}

type AncestryWalk =
  | { status: "FOUND"; depth: number }
  | { status: "ORPHAN" | "EXHAUSTED" | "BROKEN"; depth: number };

/**
 * Walk parentHash from the finalized tip down until the purchase block hash is found.
 * Height comparison alone is not used as proof of inclusion.
 */
async function walkAncestryToPurchase(input: {
  port: PaymentRpcPort;
  tip: RetrievedBlockHeader;
  purchaseHash: Hex;
  purchaseNumber: bigint;
  maxSteps: number;
}): Promise<AncestryWalk> {
  let current: RetrievedBlockHeader | null = input.tip;
  let depth = 0;
  const seen = new Set<string>();

  while (current && depth <= input.maxSteps) {
    if (current.hash.toLowerCase() === input.purchaseHash.toLowerCase()) {
      if (current.number !== input.purchaseNumber) {
        return { status: "BROKEN", depth };
      }
      return { status: "FOUND", depth };
    }
    if (current.number < input.purchaseNumber) {
      return { status: "ORPHAN", depth };
    }
    const key = current.hash.toLowerCase();
    if (seen.has(key)) return { status: "BROKEN", depth };
    seen.add(key);

    if (current.number === 0n) return { status: "ORPHAN", depth };

    const parent = await input.port.getBlockHeaderByHash(current.parentHash);
    if (!parent) return { status: "EXHAUSTED", depth };
    if (parent.hash.toLowerCase() !== current.parentHash.toLowerCase()) {
      return { status: "BROKEN", depth };
    }
    if (parent.number + 1n !== current.number) {
      return { status: "BROKEN", depth };
    }
    current = parent;
    depth += 1;
  }

  return { status: "EXHAUSTED", depth };
}
