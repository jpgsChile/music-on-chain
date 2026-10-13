import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { canonicalCommitments } from "@/lib/fan-economy/materialization/service";

export const OUTBOX_OPERATION = "lock_redemption";
export const UNCONFIGURED_TARGET = "unconfigured";
const CONTRACT_ID = /^C[A-Z2-7]{55}$/;

export type PublicationTarget = {
  network: string;
  contractId: string;
};

export type RecordedRedemption = {
  redemptionId: string;
  revenueId: string;
  releaseId: string;
  units: string;
  scale: number;
  shares: { actorRef: string; shareBps: number }[];
};

/** Public contract coordinates only. Secrets are never read here. */
export function readPublicationTarget(env: Record<string, string | undefined> = process.env): PublicationTarget {
  const network = env.STELLAR_NETWORK?.trim() || UNCONFIGURED_TARGET;
  const contractId = env.MOC_FAN_ECONOMY_CONTRACT_ID?.trim() || UNCONFIGURED_TARGET;
  if (network !== "testnet" && network !== UNCONFIGURED_TARGET) {
    return { network: UNCONFIGURED_TARGET, contractId: UNCONFIGURED_TARGET };
  }
  return { network, contractId };
}

/** Testnet and a contract id only. Mainnet and partial targets stay unpublished. */
export function publicationTargetAllowed(target: PublicationTarget): boolean {
  return target.network === "testnet" && CONTRACT_ID.test(target.contractId);
}

export function publicationPayload(recorded: RecordedRedemption) {
  const commitments = canonicalCommitments({
    redemptionId: recorded.redemptionId,
    revenueId: recorded.revenueId,
    shares: recorded.shares,
  });
  const payload = {
    amount: recorded.units,
    distributionHash: commitments.distributionHash,
    economicHash: commitments.materializationHash,
    operation: OUTBOX_OPERATION,
    redemptionHash: commitments.redemptionHash,
    redemptionId: recorded.redemptionId,
    releaseId: recorded.releaseId,
    revenueHash: commitments.revenueHash,
    revenueId: recorded.revenueId,
    scale: recorded.scale,
  };
  const encoded = JSON.stringify(payload);
  return {
    ...commitments,
    payload,
    payloadHash: createHash("sha256").update(encoded).digest("hex"),
  };
}

export function sanitizeOutboxError(error: unknown): string {
  const raw = error instanceof Error ? error.message : "FAILED";
  if (/secret|seed|private key|SECRET/i.test(raw)) return "SANITIZED_FAILURE";
  const cleaned = raw.replace(/S[A-Z2-7]{55}/g, "[redacted]").replace(/\s+/g, " ").trim();
  return (cleaned || "FAILED").slice(0, 160);
}

/** Inserts the evidence intention in the caller's economic transaction. */
export async function enqueuePublicationIntent(
  tx: Prisma.TransactionClient,
  recorded: RecordedRedemption,
  env: Record<string, string | undefined> = process.env
): Promise<void> {
  const existing = await tx.sorobanPublicationIntent.findUnique({ where: { redemptionId: recorded.redemptionId } });
  if (existing) return;
  const target = readPublicationTarget(env);
  const built = publicationPayload(recorded);
  const now = new Date();
  await tx.sorobanPublicationIntent.create({
    data: {
      id: `outbox:${recorded.redemptionId}`,
      operation: OUTBOX_OPERATION,
      network: target.network,
      contractId: target.contractId,
      redemptionId: recorded.redemptionId,
      revenueId: recorded.revenueId,
      economicHash: built.payload.economicHash,
      distributionHash: built.payload.distributionHash,
      payload: built.payload,
      payloadHash: built.payloadHash,
      state: "PENDING",
      attemptCount: 0,
      nextAttemptAt: now,
      version: 0,
      updatedAt: now,
    },
  });
}
