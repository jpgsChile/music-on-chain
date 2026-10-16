import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { getAddress, keccak256, toBytes } from "viem";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { EVIDENCE_VERIFIER_VERSION } from "../types";
import { createAtomicPurchaseEvidenceRepository } from "./repository";
import type { PersistObservationInput } from "./types";

describe("atomic purchase evidence concurrency", () => {
  let client: PrismaClient;
  let file: string;
  let repo: ReturnType<typeof createAtomicPurchaseEvidenceRepository>;

  beforeAll(async () => {
    const opened = await openIsolatedPrisma();
    client = opened.client;
    file = opened.file;
    repo = createAtomicPurchaseEvidenceRepository(client);
  });

  afterAll(async () => {
    await closeIsolatedPrisma(client, file);
  });

  it("two concurrent identical observations leave one row and idempotent outcomes", async () => {
    const input: PersistObservationInput = {
      purchaseOrderRef: "concurrent-order",
      chainId: 84532,
      contractAddress: getAddress("0x0000000000000000000000000000000000000A11"),
      transactionHash: keccak256(toBytes("concurrent-tx")),
      logIndex: 7,
      blockNumber: 200n,
      blockHash: keccak256(toBytes("concurrent-block")),
      orderId: keccak256(toBytes("concurrent-onchain")),
      snapshotHash: keccak256(toBytes("concurrent-snap")),
      payer: getAddress("0x00000000000000000000000000000000000000B1"),
      token: getAddress("0x00000000000000000000000000000000000000C1"),
      grossAmount: 5_000_000n,
      recipientsHash: keccak256(toBytes("concurrent-recipients")),
      policyVersion: 2,
      policyIdHash: keccak256(toBytes("moc-product-fee-v2")),
      verificationVersion: EVIDENCE_VERIFIER_VERSION,
      evidenceStatus: "EXECUTION_VALID",
      finalityStatus: "FINALITY_PENDING",
      claimOrder: true,
    };

    const [left, right] = await Promise.all([
      repo.recordObservation(input),
      repo.recordObservation(input),
    ]);

    const outcomes = [left.outcome, right.outcome].sort();
    expect(outcomes).toContain("CREATED");
    expect(outcomes.every((row) => row === "CREATED" || row === "IDEMPOTENT_REPLAY")).toBe(true);
    expect(left.evidenceId).toBe(right.evidenceId);

    const stored = await repo.getByEvent(84532, input.transactionHash, 7);
    expect(stored).not.toBeNull();
    const count = await client.atomicPurchaseEvidence.count({
      where: {
        chainId: 84532,
        transactionHash: input.transactionHash.toLowerCase(),
        logIndex: 7,
      },
    });
    expect(count).toBe(1);
  });

  it("simulates a crash before commit by aborting a transaction without leaving evidence", async () => {
    let aborted = false;
    try {
      await client.$transaction(async (tx) => {
        await tx.atomicPurchaseEvidence.create({
          data: {
            id: "crash-evidence",
            purchaseOrderRef: "crash-order",
            chainId: 84532,
            contractAddress: "0x0000000000000000000000000000000000000a11",
            transactionHash: keccak256(toBytes("crash-tx")).toLowerCase(),
            logIndex: 99,
            blockNumber: "1",
            blockHash: keccak256(toBytes("crash-block")).toLowerCase(),
            evidenceStatus: "OBSERVED",
            finalityStatus: "NONE",
            verificationVersion: EVIDENCE_VERIFIER_VERSION,
            snapshotHash: keccak256(toBytes("crash-snap")).toLowerCase(),
            orderId: keccak256(toBytes("crash-order-id")).toLowerCase(),
            canonicalEvidenceHash: "pending",
            payer: "0x00000000000000000000000000000000000000b1",
            token: "0x00000000000000000000000000000000000000c1",
            grossAmount: "1",
            recipientsHash: keccak256(toBytes("crash-rec")).toLowerCase(),
            policyVersion: 2,
            policyIdHash: keccak256(toBytes("moc-product-fee-v2")).toLowerCase(),
          },
        });
        aborted = true;
        throw new Error("SIMULATED_CRASH");
      });
    } catch (error) {
      expect(String(error)).toContain("SIMULATED_CRASH");
    }
    expect(aborted).toBe(true);
    const row = await client.atomicPurchaseEvidence.findUnique({ where: { id: "crash-evidence" } });
    expect(row).toBeNull();

    const retry = await repo.recordObservation({
      purchaseOrderRef: "crash-order",
      chainId: 84532,
      contractAddress: getAddress("0x0000000000000000000000000000000000000A11"),
      transactionHash: keccak256(toBytes("crash-tx")),
      logIndex: 99,
      blockNumber: 1n,
      blockHash: keccak256(toBytes("crash-block")),
      orderId: keccak256(toBytes("crash-order-id")),
      snapshotHash: keccak256(toBytes("crash-snap")),
      payer: getAddress("0x00000000000000000000000000000000000000B1"),
      token: getAddress("0x00000000000000000000000000000000000000C1"),
      grossAmount: 1n,
      recipientsHash: keccak256(toBytes("crash-rec")),
      policyVersion: 2,
      policyIdHash: keccak256(toBytes("moc-product-fee-v2")),
      verificationVersion: EVIDENCE_VERIFIER_VERSION,
      evidenceStatus: "EXECUTION_VALID",
      finalityStatus: "FINALITY_PENDING",
      claimOrder: true,
    });
    expect(retry.outcome).toBe("CREATED");
  });
});
