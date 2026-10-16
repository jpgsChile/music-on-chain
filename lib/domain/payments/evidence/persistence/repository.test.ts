import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { getAddress, keccak256, toBytes } from "viem";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { EVIDENCE_VERIFIER_VERSION } from "../types";
import { createAtomicPurchaseEvidenceRepository } from "./repository";
import type { PersistObservationInput } from "./types";

const ORDER = "order-ref-1";
const TX = keccak256(toBytes("persist-tx"));
const BLOCK = keccak256(toBytes("persist-block"));
const CONTRACT = getAddress("0x0000000000000000000000000000000000000A11");
const PAYER = getAddress("0x00000000000000000000000000000000000000B1");
const TOKEN = getAddress("0x00000000000000000000000000000000000000C1");

function baseInput(overrides: Partial<PersistObservationInput> = {}): PersistObservationInput {
  return {
    purchaseOrderRef: ORDER,
    chainId: 84532,
    contractAddress: CONTRACT,
    transactionHash: TX,
    logIndex: 5,
    blockNumber: 100n,
    blockHash: BLOCK,
    orderId: keccak256(toBytes("onchain-order")),
    snapshotHash: keccak256(toBytes("snap")),
    payer: PAYER,
    token: TOKEN,
    grossAmount: 1_000_000n,
    recipientsHash: keccak256(toBytes("recipients")),
    policyVersion: 2,
    policyIdHash: keccak256(toBytes("moc-product-fee-v2")),
    verificationVersion: EVIDENCE_VERIFIER_VERSION,
    evidenceStatus: "EXECUTION_VALID",
    finalityStatus: "FINALITY_PENDING",
    claimOrder: true,
    ...overrides,
  };
}

describe("atomic purchase evidence repository", () => {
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

  it("creates the first observation and replays an identical payload", async () => {
    const first = await repo.recordObservation(baseInput());
    expect(first.outcome).toBe("CREATED");
    const replay = await repo.recordObservation(baseInput());
    expect(replay.outcome).toBe("IDEMPOTENT_REPLAY");
    expect(replay.evidenceId).toBe(first.evidenceId);
    const attempts = await repo.listAttempts(ORDER);
    expect(attempts.length).toBeGreaterThanOrEqual(2);
  });

  it("rejects a retry with a different payload as CONFLICT", async () => {
    const input = baseInput({
      purchaseOrderRef: "order-ref-2",
      transactionHash: keccak256(toBytes("persist-tx-2")),
      orderId: keccak256(toBytes("onchain-order-2")),
      logIndex: 6,
    });
    await repo.recordObservation(input);
    const conflict = await repo.recordObservation({
      ...input,
      grossAmount: 2_000_000n,
    });
    expect(conflict.outcome).toBe("CONFLICT");
    expect(conflict.evidenceStatus).toBe("CONFLICTED");
  });

  it("allows the same txHash with distinct logIndex", async () => {
    const sharedTx = keccak256(toBytes("shared-tx"));
    const a = await repo.recordObservation(
      baseInput({
        purchaseOrderRef: "order-ref-3a",
        transactionHash: sharedTx,
        logIndex: 10,
        orderId: keccak256(toBytes("order-3a")),
      }),
    );
    const b = await repo.recordObservation(
      baseInput({
        purchaseOrderRef: "order-ref-3b",
        transactionHash: sharedTx,
        logIndex: 11,
        orderId: keccak256(toBytes("order-3b")),
      }),
    );
    expect(a.outcome).toBe("CREATED");
    expect(b.outcome).toBe("CREATED");
    expect(a.evidenceId).not.toBe(b.evidenceId);
  });

  it("rejects a second accepted evidence claiming the same order", async () => {
    const first = await repo.recordObservation(
      baseInput({
        purchaseOrderRef: "order-claimed",
        transactionHash: keccak256(toBytes("claim-tx-1")),
        logIndex: 20,
        orderId: keccak256(toBytes("claim-order-1")),
      }),
    );
    expect(first.outcome).toBe("CREATED");
    const second = await repo.recordObservation(
      baseInput({
        purchaseOrderRef: "order-claimed",
        transactionHash: keccak256(toBytes("claim-tx-2")),
        logIndex: 21,
        orderId: keccak256(toBytes("claim-order-2")),
      }),
    );
    expect(second.outcome).toBe("ORDER_CLAIMED");
    expect(second.evidenceStatus).toBe("CONFLICTED");
  });

  it("marks REORG_DETECTED when finality conflicts after confirmation", async () => {
    const created = await repo.recordObservation(
      baseInput({
        purchaseOrderRef: "order-reorg",
        transactionHash: keccak256(toBytes("reorg-tx")),
        logIndex: 30,
        orderId: keccak256(toBytes("reorg-order")),
        finalityStatus: "FINALITY_CONFIRMED",
      }),
    );
    expect(created.outcome).toBe("CREATED");
    if (created.outcome !== "CREATED" && created.outcome !== "IDEMPOTENT_REPLAY") {
      throw new Error("expected created evidence");
    }
    const updated = await repo.updateFinality({
      evidenceId: created.evidenceId,
      finalityStatus: "FINALITY_CONFLICT",
      blockHash: keccak256(toBytes("new-block")),
      verificationVersion: EVIDENCE_VERIFIER_VERSION,
      reasonCode: "SOURCES_DISAGREE",
    });
    expect(updated).toEqual({ ok: true, evidenceStatus: "REORG_DETECTED" });
  });

  it("keeps invalid evidence and allows a corrected observation on a new log identity", async () => {
    const invalid = await repo.recordObservation(
      baseInput({
        purchaseOrderRef: "order-corrected",
        transactionHash: keccak256(toBytes("bad-tx")),
        logIndex: 40,
        orderId: keccak256(toBytes("corrected-order")),
        evidenceStatus: "INVALID",
        claimOrder: false,
        failureReason: "FALSE_TOKEN",
      }),
    );
    expect(invalid.outcome).toBe("CREATED");
    const corrected = await repo.recordObservation(
      baseInput({
        purchaseOrderRef: "order-corrected",
        transactionHash: keccak256(toBytes("good-tx")),
        logIndex: 41,
        orderId: keccak256(toBytes("corrected-order-2")),
        evidenceStatus: "EXECUTION_VALID",
        claimOrder: true,
      }),
    );
    expect(corrected.outcome).toBe("CREATED");
  });

  it("rejects a verifier version change as a payload conflict on the same event", async () => {
    const input = baseInput({
      purchaseOrderRef: "order-version",
      transactionHash: keccak256(toBytes("version-tx")),
      logIndex: 50,
      orderId: keccak256(toBytes("version-order")),
    });
    await repo.recordObservation(input);
    const conflict = await repo.recordObservation({
      ...input,
      verificationVersion: "moc-pay-002d1-v0-broken",
    });
    expect(conflict.outcome).toBe("CONFLICT");
  });
});
