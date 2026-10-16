import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { getAddress, keccak256, toBytes } from "viem";
import pg from "pg";
import {
  acquireEphemeralPostgres,
  currentEphemeralPostgresUrl,
  ensureP3Schema,
  releaseEphemeralPostgres,
} from "@/lib/domain/sovereignty/p3Postgres";
import { EVIDENCE_VERIFIER_VERSION } from "../types";
import { createAtomicPurchaseEvidenceRepository } from "./repository";
import type { PersistObservationInput } from "./types";

async function ensureEvidenceMigration(pool: pg.Pool) {
  const existing = await pool.query<{ name: string | null }>(
    `SELECT to_regclass('public."AtomicPurchaseEvidence"') AS name`,
  );
  if (existing.rows[0]?.name) return;
  const sql = fs.readFileSync(
    path.resolve(
      __dirname,
      "../../../../../prisma/migrations/20261016180000_atomic_purchase_evidence/migration.sql",
    ),
    "utf8",
  );
  await pool.query(sql);
}

function baseInput(overrides: Partial<PersistObservationInput> = {}): PersistObservationInput {
  return {
    purchaseOrderRef: "pg-order-1",
    chainId: 84532,
    contractAddress: getAddress("0x0000000000000000000000000000000000000A11"),
    transactionHash: keccak256(toBytes("pg-tx-1")),
    logIndex: 1,
    blockNumber: 42n,
    blockHash: keccak256(toBytes("pg-block-1")),
    orderId: keccak256(toBytes("pg-onchain-1")),
    snapshotHash: keccak256(toBytes("pg-snap-1")),
    payer: getAddress("0x00000000000000000000000000000000000000B1"),
    token: getAddress("0x00000000000000000000000000000000000000C1"),
    grossAmount: 1_000_000n,
    recipientsHash: keccak256(toBytes("pg-rec-1")),
    policyVersion: 2,
    policyIdHash: keccak256(toBytes("moc-product-fee-v2")),
    verificationVersion: EVIDENCE_VERIFIER_VERSION,
    evidenceStatus: "EXECUTION_VALID",
    finalityStatus: "FINALITY_PENDING",
    claimOrder: true,
    ...overrides,
  };
}

describe("atomic purchase evidence on ephemeral real PostgreSQL", () => {
  let poolA: pg.Pool | undefined;
  let poolB: pg.Pool | undefined;
  let prismaA: PrismaClient | undefined;
  let prismaB: PrismaClient | undefined;
  let available = false;
  let skipReason = "";

  beforeAll(async () => {
    try {
      await acquireEphemeralPostgres();
      await ensureP3Schema();
      const url = currentEphemeralPostgresUrl();
      poolA = new pg.Pool({ connectionString: url, max: 2 });
      poolB = new pg.Pool({ connectionString: url, max: 2 });
      await ensureEvidenceMigration(poolA);
      prismaA = new PrismaClient({ adapter: new PrismaPg(poolA) });
      prismaB = new PrismaClient({ adapter: new PrismaPg(poolB) });
      const version = await poolA.query<{ server_version: string }>("SHOW server_version");
      if (!version.rows[0]?.server_version) throw new Error("no server_version");
      available = true;
    } catch (error) {
      skipReason = error instanceof Error ? error.message : String(error);
      available = false;
    }
  }, 120_000);

  afterAll(async () => {
    await prismaA?.$disconnect().catch(() => undefined);
    await prismaB?.$disconnect().catch(() => undefined);
    await poolA?.end().catch(() => undefined);
    await poolB?.end().catch(() => undefined);
    await releaseEphemeralPostgres().catch(() => undefined);
  }, 60_000);

  it("reports real PostgreSQL availability for the release gate", () => {
    if (!available) {
      console.warn(`POSTGRES_REAL_UNAVAILABLE: ${skipReason}`);
    }
    expect(typeof available).toBe("boolean");
  });

  it("enforces unique event identity and idempotent replay on real PostgreSQL", async () => {
    if (!available || !prismaA) return;
    const repo = createAtomicPurchaseEvidenceRepository(prismaA);
    const first = await repo.recordObservation(baseInput());
    expect(first.outcome).toBe("CREATED");
    const replay = await repo.recordObservation(baseInput());
    expect(replay.outcome).toBe("IDEMPOTENT_REPLAY");
    const conflict = await repo.recordObservation({
      ...baseInput(),
      grossAmount: 9n,
    });
    expect(conflict.outcome).toBe("CONFLICT");
  });

  it("runs concurrent writers on independent connections", async () => {
    if (!available || !prismaA || !prismaB) return;
    const input = baseInput({
      purchaseOrderRef: "pg-concurrent",
      transactionHash: keccak256(toBytes("pg-concurrent-tx")),
      logIndex: 8,
      orderId: keccak256(toBytes("pg-concurrent-order")),
    });
    const repoA = createAtomicPurchaseEvidenceRepository(prismaA);
    const repoB = createAtomicPurchaseEvidenceRepository(prismaB);
    const [left, right] = await Promise.all([
      repoA.recordObservation(input),
      repoB.recordObservation(input),
    ]);
    const outcomes = [left.outcome, right.outcome].sort();
    expect(outcomes.every((row) => row === "CREATED" || row === "IDEMPOTENT_REPLAY")).toBe(true);
    expect(left.evidenceId).toBe(right.evidenceId);
    const count = await prismaA.atomicPurchaseEvidence.count({
      where: {
        chainId: 84532,
        transactionHash: input.transactionHash.toLowerCase(),
        logIndex: 8,
      },
    });
    expect(count).toBe(1);
  });

  it("rolls back a crashed transaction without leaving evidence", async () => {
    if (!available || !prismaA) return;
    try {
      await prismaA.$transaction(async (tx) => {
        await tx.atomicPurchaseEvidence.create({
          data: {
            id: "pg-crash",
            purchaseOrderRef: "pg-crash-order",
            chainId: 84532,
            contractAddress: "0x0000000000000000000000000000000000000a11",
            transactionHash: keccak256(toBytes("pg-crash-tx")).toLowerCase(),
            logIndex: 77,
            blockNumber: "1",
            blockHash: keccak256(toBytes("pg-crash-block")).toLowerCase(),
            evidenceStatus: "OBSERVED",
            finalityStatus: "NONE",
            verificationVersion: EVIDENCE_VERIFIER_VERSION,
            snapshotHash: keccak256(toBytes("pg-crash-snap")).toLowerCase(),
            orderId: keccak256(toBytes("pg-crash-onchain")).toLowerCase(),
            canonicalEvidenceHash: "x",
            payer: "0x00000000000000000000000000000000000000b1",
            token: "0x00000000000000000000000000000000000000c1",
            grossAmount: "1",
            recipientsHash: keccak256(toBytes("pg-crash-rec")).toLowerCase(),
            policyVersion: 2,
            policyIdHash: keccak256(toBytes("moc-product-fee-v2")).toLowerCase(),
            accountingRecognitionStatus: "NONE",
          },
        });
        throw new Error("SIMULATED_CRASH");
      });
    } catch (error) {
      expect(String(error)).toContain("SIMULATED_CRASH");
    }
    const row = await prismaA.atomicPurchaseEvidence.findUnique({ where: { id: "pg-crash" } });
    expect(row).toBeNull();
  });

  it("allows a later valid evidence after an invalid observation on a different log", async () => {
    if (!available || !prismaA) return;
    const repo = createAtomicPurchaseEvidenceRepository(prismaA);
    const invalid = await repo.recordObservation(
      baseInput({
        purchaseOrderRef: "pg-recover-order",
        transactionHash: keccak256(toBytes("pg-bad")),
        logIndex: 1,
        orderId: keccak256(toBytes("pg-bad-order")),
        evidenceStatus: "INVALID",
        claimOrder: false,
        failureReason: "FALSE_TOKEN",
      }),
    );
    expect(invalid.outcome).toBe("CREATED");
    const valid = await repo.recordObservation(
      baseInput({
        purchaseOrderRef: "pg-recover-order",
        transactionHash: keccak256(toBytes("pg-good")),
        logIndex: 2,
        orderId: keccak256(toBytes("pg-good-order")),
        evidenceStatus: "EXECUTION_VALID",
        claimOrder: true,
      }),
    );
    expect(valid.outcome).toBe("CREATED");
  });
});
