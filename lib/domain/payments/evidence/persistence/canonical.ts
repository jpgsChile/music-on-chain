import { createHash } from "node:crypto";
import type { PersistObservationInput } from "./types";

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>).sort(([a], [b]) =>
      a.localeCompare(b),
    );
    return `{${entries.map(([key, item]) => `${JSON.stringify(key)}:${canonical(item)}`).join(",")}}`;
  }
  return JSON.stringify(value);
}

/** Stable hash of the observable payload. Retries with a different payload are conflicts. */
export function canonicalEvidenceHash(input: PersistObservationInput): string {
  return createHash("sha256")
    .update(
      canonical({
        purchaseOrderRef: input.purchaseOrderRef,
        chainId: input.chainId,
        contractAddress: input.contractAddress.toLowerCase(),
        transactionHash: input.transactionHash.toLowerCase(),
        logIndex: input.logIndex,
        blockNumber: input.blockNumber.toString(),
        blockHash: input.blockHash.toLowerCase(),
        orderId: input.orderId.toLowerCase(),
        snapshotHash: input.snapshotHash.toLowerCase(),
        payer: input.payer.toLowerCase(),
        token: input.token.toLowerCase(),
        grossAmount: input.grossAmount.toString(),
        recipientsHash: input.recipientsHash.toLowerCase(),
        policyVersion: input.policyVersion,
        policyIdHash: input.policyIdHash.toLowerCase(),
        verificationVersion: input.verificationVersion,
        evidenceStatus: input.evidenceStatus,
        failureReason: input.failureReason ?? null,
        normalizedTransfers:
          input.normalized?.transfers.map((row) => ({
            logIndex: row.logIndex,
            from: row.from.toLowerCase(),
            to: row.to.toLowerCase(),
            amount: row.amount.toString(),
            role: row.role,
          })) ?? null,
      }),
    )
    .digest("hex");
}

export function payloadHash(input: PersistObservationInput): string {
  return canonicalEvidenceHash(input);
}
