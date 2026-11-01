import { assessRpcIndependence, refuseSingleOperatorFinality, type OperatorRef } from "./rpcQuorum";

export type QuorumObservation = {
  primary: OperatorRef | null;
  secondary: OperatorRef | null;
  receiptHashes: readonly [string | null, string | null];
  finalizedHeaderHashes: readonly [string | null, string | null];
  ancestryCheckedOnBoth: boolean;
};

export type QuorumDecision = {
  confirmFinality: false;
  fundingVerified: false;
  reason: string;
};

/** Receipt or header agreement never confirms finality from one operator, and never sets funding. */
export function decideQuorum(observation: QuorumObservation): QuorumDecision {
  const closed = { confirmFinality: false as const, fundingVerified: false as const };
  const independence = assessRpcIndependence(observation.primary, observation.secondary);
  if (!independence.independent) {
    const single = refuseSingleOperatorFinality();
    return { ...closed, reason: independence.reason === "OPERATORS_MISSING" ? single.reasonCode : independence.reason };
  }
  const [receiptA, receiptB] = observation.receiptHashes;
  if (!receiptA || !receiptB || receiptA !== receiptB) {
    return { ...closed, reason: "RECEIPT_DISAGREEMENT" };
  }
  const [headerA, headerB] = observation.finalizedHeaderHashes;
  if (!headerA || !headerB || headerA !== headerB) {
    return { ...closed, reason: "FINALITY_DISAGREEMENT" };
  }
  if (!observation.ancestryCheckedOnBoth) {
    return { ...closed, reason: "HEADERS_AGREE_ANCESTRY_NOT_CHECKED" };
  }
  return { ...closed, reason: "QUORUM_AGREES_FUNDING_STILL_CLOSED" };
}
