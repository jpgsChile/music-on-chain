import {
  EVIDENCE_VERIFIER_VERSION,
  type EvaluateFinalityResult,
  type FinalityEvidence,
} from "./types";

/**
 * Pure evaluation of synthetic finality evidence.
 * Does not select an RPC, invent confirmations, or write revenue.
 */
export function evaluateFinalityEvidence(evidence: FinalityEvidence): EvaluateFinalityResult {
  const base = {
    observedBlockHash: evidence.observedBlockHash,
    observedBlockNumber: evidence.observedBlockNumber,
    verifierVersion: EVIDENCE_VERIFIER_VERSION,
  };

  if (!evidence || evidence.observedBlockHash === undefined || evidence.observedBlockNumber === undefined) {
    return { status: "VALID_EXECUTION", reasonCode: "FINALITY_EVIDENCE_INCOMPLETE", ...base };
  }

  if (evidence.invalidated) {
    return { status: "FINALITY_CONFLICT", reasonCode: "EVIDENCE_INVALIDATED", ...base };
  }

  if (!evidence.sourceA || !evidence.sourceB || !Array.isArray(evidence.finalizedChain)) {
    return { status: "VALID_EXECUTION", reasonCode: "FINALITY_EVIDENCE_INCOMPLETE", ...base };
  }

  if (
    evidence.sourceA.blockHash.toLowerCase() !== evidence.sourceB.blockHash.toLowerCase() ||
    evidence.sourceA.blockNumber !== evidence.sourceB.blockNumber
  ) {
    return { status: "FINALITY_CONFLICT", reasonCode: "SOURCES_DISAGREE", ...base };
  }

  if (
    evidence.sourceA.blockNumber !== evidence.observedBlockNumber ||
    evidence.sourceA.blockHash.toLowerCase() !== evidence.observedBlockHash.toLowerCase()
  ) {
    return { status: "FINALITY_CONFLICT", reasonCode: "SOURCE_HASH_MISMATCH", ...base };
  }

  const inFinalized = evidence.finalizedChain.some(
    (entry) =>
      entry.blockNumber === evidence.observedBlockNumber &&
      entry.blockHash.toLowerCase() === evidence.observedBlockHash.toLowerCase(),
  );

  if (!inFinalized) {
    const tip = evidence.finalizedChain.reduce<bigint | null>((max, entry) => {
      if (max === null || entry.blockNumber > max) return entry.blockNumber;
      return max;
    }, null);
    if (tip !== null && evidence.observedBlockNumber > tip) {
      return { status: "FINALITY_PENDING", reasonCode: "BLOCK_AFTER_FINALIZED_TIP", ...base };
    }
    return { status: "FINALITY_PENDING", reasonCode: "BLOCK_NOT_IN_FINALIZED_CHAIN", ...base };
  }

  return { status: "FINALITY_CONFIRMED", reasonCode: "FINALIZED_AND_AGREED", ...base };
}
