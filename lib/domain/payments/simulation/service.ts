import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { BASE_SEPOLIA_CHAIN_ID } from "@/lib/domain/economics/execution/base/sepoliaGuard";
import { priceToMinorUnits } from "@/lib/domain/economics/money";
import { distributionRuleFromRelease } from "@/lib/domain/economics/fromParticipation";
import {
  ACCOUNT_CREATIVE_PAYABLE,
  ACCOUNT_PROTOCOL_PAYABLE,
  ACCOUNT_SALES,
  ORDER_TTL_MS,
  SIMULATED_ACCESS_WITHHELD,
  SIMULATED_ASSET_ID,
  SIMULATED_DECIMALS,
  SIMULATED_INTENT_ACCEPTED,
  SIMULATED_INTENT_OPEN,
  SIMULATED_ORDER_ACCEPTED,
  SIMULATED_ORDER_EXPIRED,
  SIMULATED_ORDER_OPEN,
  SIMULATED_PAYMENT_ACCEPTED,
  SIMULATED_RECONCILIATION_EXCEPTION,
  SIMULATED_RECONCILIATION_MATCHED,
  SIMULATED_USDC_REFERENCE,
} from "@/lib/domain/payments/simulation/constants";
import {
  assertEphemeralDatabaseName,
  assertEvidenceKey,
  assertSimulationPermitted,
  assertSimulationTarget,
  SIMULATION_APPLICATION_NAME,
  type SimulationEnv,
} from "@/lib/domain/payments/simulation/guard";
import { evaluateSimulatedTender, type SimulatedTenderAction } from "@/lib/domain/payments/simulation/provider";
import { SIMULATED_PAYMENT_DDL } from "@/lib/domain/payments/simulation/schema";
import { buildSimulatedSnapshot, hashSnapshot, type SimulatedSnapshot } from "@/lib/domain/payments/simulation/snapshot";

type Sql = Pick<PrismaClient, "$queryRaw" | "$executeRaw" | "$executeRawUnsafe" | "$transaction">;

type OrderRow = {
  id: string;
  buyer_actor_ref: string;
  release_id: string;
  work_id: string;
  idempotency_key: string;
  status: string;
  gross_units: string;
  snapshot_json: string;
  snapshot_hash: string;
  expires_at: Date;
  created_at: Date;
};

export type SimulatedOrderView = {
  orderId: string;
  buyerActorRef: string;
  releaseId: string;
  status: string;
  grossUnits: string;
  snapshot: SimulatedSnapshot;
  expiresAt: string;
  funding: null;
  access: typeof SIMULATED_ACCESS_WITHHELD;
  payableUnits: string;
  availableUnits: "0";
  custodiedUnits: "0";
  withdrawable: false;
};

function isUnique(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error);
  return message.includes("23505") || message.includes("Unique constraint");
}

function viewOf(row: OrderRow): SimulatedOrderView {
  const snapshot = JSON.parse(row.snapshot_json) as SimulatedSnapshot;
  const { integrityHash, ...body } = snapshot;
  if (hashSnapshot(body) !== integrityHash || integrityHash !== row.snapshot_hash) {
    throw new Error("SNAPSHOT_INTEGRITY");
  }
  return {
    orderId: row.id,
    buyerActorRef: row.buyer_actor_ref,
    releaseId: row.release_id,
    status: row.status,
    grossUnits: row.gross_units,
    snapshot,
    expiresAt: new Date(row.expires_at).toISOString(),
    funding: null,
    access: SIMULATED_ACCESS_WITHHELD,
    payableUnits: row.status === SIMULATED_ORDER_ACCEPTED ? snapshot.grossUnits : "0",
    availableUnits: "0",
    custodiedUnits: "0",
    withdrawable: false,
  };
}

async function assertIsolatedDatabase(db: Sql, env: SimulationEnv): Promise<void> {
  assertSimulationPermitted(env);
  assertSimulationTarget(env);
  const rows = await db.$queryRaw<Array<{ name: string; application_name: string; extra: number }>>`
    SELECT current_database() AS name,
           current_setting('application_name') AS application_name,
           (
             SELECT COUNT(*)::int
             FROM pg_database
             WHERE datallowconn
               AND NOT datistemplate
               AND datname NOT IN ('postgres', current_database())
           ) AS extra
  `;
  const row = rows[0];
  const expected = env.MOC_PAY_SIMULATION_DB_NAME?.trim() ?? "";
  if (!row || row.name !== expected || row.application_name !== SIMULATION_APPLICATION_NAME || Number(row.extra) !== 0) {
    throw new Error("SIMULATION_DATABASE_FORBIDDEN");
  }
  assertEphemeralDatabaseName(row.name);
}

export async function ensureSimulatedPaymentSchema(db: Sql, env: SimulationEnv): Promise<void> {
  await assertIsolatedDatabase(db, env);
  for (const statement of SIMULATED_PAYMENT_DDL) {
    await db.$executeRawUnsafe(statement);
  }
}

async function findByKey(db: Sql, buyerActorRef: string, idempotencyKey: string): Promise<OrderRow | null> {
  const rows = await db.$queryRaw<OrderRow[]>`
    SELECT id, buyer_actor_ref, release_id, work_id, idempotency_key, status, gross_units,
           snapshot_json, snapshot_hash, expires_at, created_at
    FROM sim_purchase_order
    WHERE buyer_actor_ref = ${buyerActorRef} AND idempotency_key = ${idempotencyKey}
  `;
  return rows[0] ?? null;
}

async function findById(db: Sql, orderId: string): Promise<OrderRow | null> {
  const rows = await db.$queryRaw<OrderRow[]>`
    SELECT id, buyer_actor_ref, release_id, work_id, idempotency_key, status, gross_units,
           snapshot_json, snapshot_hash, expires_at, created_at
    FROM sim_purchase_order
    WHERE id = ${orderId}
  `;
  return rows[0] ?? null;
}

export async function createSimulatedPurchaseOrder(
  db: PrismaClient,
  input: {
    env: SimulationEnv;
    buyerActorRef: string;
    releaseId: string;
    idempotencyKey: string;
    treasuryActorRef: string;
    now?: Date;
    ttlMs?: number;
    /** Server fixture for amounts the float price column cannot round-trip. HTTP must not set this. */
    internalServerAtomicUnits?: bigint;
    tokenContract?: string | null;
  }
): Promise<SimulatedOrderView> {
  await assertIsolatedDatabase(db, input.env);
  const now = input.now ?? new Date();
  const existing = await findByKey(db, input.buyerActorRef, input.idempotencyKey);
  if (existing) {
    if (existing.release_id !== input.releaseId) throw new Error("IDEMPOTENCY_CONFLICT");
    return viewOf(existing);
  }

  const release = await db.musicRelease.findUnique({ where: { id: input.releaseId } });
  if (!release) throw new Error("RELEASE_NOT_FOUND");
  if (release.currency !== "USDC") throw new Error("ASSET_MISMATCH");
  const treasury = await db.actor.findUnique({ where: { actorRef: input.treasuryActorRef } });
  if (!treasury) throw new Error("TREASURY_ACTOR_NOT_FOUND");
  const gross =
    input.internalServerAtomicUnits ?? priceToMinorUnits(release.priceUsdc, SIMULATED_DECIMALS);
  const rule = await distributionRuleFromRelease(release.id, db);
  const fixedAt = now.toISOString();
  const snapshot = buildSimulatedSnapshot({
    releaseId: release.id,
    workId: release.workId,
    grossUnits: gross,
    rule,
    treasuryActorRef: input.treasuryActorRef,
    tokenContract: input.tokenContract === undefined ? SIMULATED_USDC_REFERENCE : input.tokenContract,
    fixedAt,
  });
  if (snapshot.chainId !== BASE_SEPOLIA_CHAIN_ID || snapshot.decimals !== SIMULATED_DECIMALS) {
    throw new Error("DECIMALS_REJECTED");
  }
  if (snapshot.assetId !== SIMULATED_ASSET_ID) throw new Error("ASSET_MISMATCH");

  const orderId = `simorder:${randomUUID()}`;
  const itemId = `simitem:${randomUUID()}`;
  const intentId = `simintent:${randomUUID()}`;
  const expiresAt = new Date(now.getTime() + (input.ttlMs ?? ORDER_TTL_MS));
  try {
    await db.$transaction(async (tx) => {
      await tx.$executeRaw`
        INSERT INTO sim_purchase_order (
          id, buyer_actor_ref, release_id, work_id, idempotency_key, status, gross_units,
          snapshot_json, snapshot_hash, expires_at, created_at
        ) VALUES (
          ${orderId}, ${input.buyerActorRef}, ${release.id}, ${release.workId}, ${input.idempotencyKey},
          ${SIMULATED_ORDER_OPEN}, ${snapshot.grossUnits}, ${JSON.stringify(snapshot)}, ${snapshot.integrityHash},
          ${expiresAt}, ${now}
        )
      `;
      await tx.$executeRaw`
        INSERT INTO sim_purchase_item (id, order_id, release_id, quantity, unit_units)
        VALUES (${itemId}, ${orderId}, ${release.id}, ${1}, ${snapshot.grossUnits})
      `;
      await tx.$executeRaw`
        INSERT INTO sim_payment_intent (
          id, order_id, chain_id, asset_id, token_contract, decimals, atomic_units, status
        ) VALUES (
          ${intentId}, ${orderId}, ${snapshot.chainId}, ${snapshot.assetId}, ${snapshot.tokenContract},
          ${snapshot.decimals}, ${snapshot.grossUnits}, ${SIMULATED_INTENT_OPEN}
        )
      `;
    });
  } catch (error) {
    if (!isUnique(error)) throw error;
    const raced = await findByKey(db, input.buyerActorRef, input.idempotencyKey);
    if (!raced) throw error;
    if (raced.release_id !== input.releaseId) throw new Error("IDEMPOTENCY_CONFLICT");
    return viewOf(raced);
  }
  const created = await findById(db, orderId);
  if (!created) throw new Error("ORDER_PERSISTENCE");
  return viewOf(created);
}

export async function readSimulatedPurchaseOrder(
  db: Sql,
  input: { env: SimulationEnv; orderId: string; actorRef: string }
): Promise<SimulatedOrderView> {
  await assertIsolatedDatabase(db, input.env);
  const row = await findById(db, input.orderId);
  if (!row) throw new Error("ORDER_NOT_FOUND");
  if (row.buyer_actor_ref !== input.actorRef) throw new Error("ORDER_FORBIDDEN");
  return viewOf(row);
}

async function ledgerCount(db: Sql, orderId: string): Promise<number> {
  const rows = await db.$queryRaw<Array<{ count: number }>>`
    SELECT COUNT(*)::int AS count FROM sim_ledger_entry WHERE order_id = ${orderId}
  `;
  return rows[0]?.count ?? 0;
}

export async function submitSimulatedAttempt(
  db: PrismaClient,
  input: {
    env: SimulationEnv;
    orderId: string;
    actorRef: string;
    evidenceKey: string;
    action: SimulatedTenderAction;
    tenderUnits: bigint;
    now?: Date;
    fault?: "before-commit";
  }
): Promise<{ order: SimulatedOrderView; state: string; reason: string }> {
  await assertIsolatedDatabase(db, input.env);
  const evidenceKey = assertEvidenceKey(input.evidenceKey);
  const now = input.now ?? new Date();
  const peek = await findById(db, input.orderId);
  if (!peek) throw new Error("ORDER_NOT_FOUND");
  if (peek.buyer_actor_ref !== input.actorRef) throw new Error("ORDER_FORBIDDEN");
  if (new Date(peek.expires_at).getTime() <= now.getTime()) {
    await db.$executeRaw`
      UPDATE sim_purchase_order SET status = ${SIMULATED_ORDER_EXPIRED} WHERE id = ${peek.id}
    `;
    throw new Error("ORDER_EXPIRED");
  }
  let outcome: { state: string; reason: string };
  try {
    outcome = await db.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<OrderRow[]>`
      SELECT id, buyer_actor_ref, release_id, work_id, idempotency_key, status, gross_units,
             snapshot_json, snapshot_hash, expires_at, created_at
      FROM sim_purchase_order
      WHERE id = ${input.orderId}
      FOR UPDATE
    `;
    const row = locked[0];
    if (!row) throw new Error("ORDER_NOT_FOUND");
    if (row.buyer_actor_ref !== input.actorRef) throw new Error("ORDER_FORBIDDEN");
    const prior = await tx.$queryRaw<Array<{ id: string; order_id: string; state: string }>>`
      SELECT id, order_id, state FROM sim_payment_attempt WHERE evidence_key = ${evidenceKey}
    `;
    if (prior[0]) {
      if (prior[0].order_id !== row.id) throw new Error("EVIDENCE_REPLAY");
      return { state: prior[0].state, reason: "IDEMPOTENT" };
    }
    if (row.status !== SIMULATED_ORDER_OPEN) throw new Error("ORDER_NOT_OPEN");
    const decision = evaluateSimulatedTender(BigInt(row.gross_units), input.action, input.tenderUnits);
    const attemptId = `simattempt:${randomUUID()}`;
    const evidenceId = `simevidence:${randomUUID()}`;
    const intents = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT id FROM sim_payment_intent WHERE order_id = ${row.id}
    `;
    const intentId = intents[0]?.id;
    if (!intentId) throw new Error("INTENT_MISSING");
    await tx.$executeRaw`
      INSERT INTO sim_payment_attempt (
        id, intent_id, order_id, evidence_key, claimed_units, state, reason, created_at
      ) VALUES (
        ${attemptId}, ${intentId}, ${row.id}, ${evidenceKey}, ${input.tenderUnits.toString()},
        ${decision.state}, ${decision.reason}, ${now}
      )
    `;
    await tx.$executeRaw`
      INSERT INTO sim_payment_evidence (id, attempt_id, order_id, state, atomic_units, simulated)
      VALUES (${evidenceId}, ${attemptId}, ${row.id}, ${decision.state}, ${input.tenderUnits.toString()}, ${true})
    `;
    if (decision.state === SIMULATED_PAYMENT_ACCEPTED) {
      const snapshot = JSON.parse(row.snapshot_json) as SimulatedSnapshot;
      await writeObligations(tx, row.id, snapshot);
      await tx.$executeRaw`
        INSERT INTO sim_access_decision (order_id, state)
        VALUES (${row.id}, ${SIMULATED_ACCESS_WITHHELD})
        ON CONFLICT (order_id) DO NOTHING
      `;
      await tx.$executeRaw`
        UPDATE sim_purchase_order SET status = ${SIMULATED_ORDER_ACCEPTED} WHERE id = ${row.id}
      `;
      await tx.$executeRaw`
        UPDATE sim_payment_intent SET status = ${SIMULATED_INTENT_ACCEPTED} WHERE id = ${intentId}
      `;
    }
    if (input.fault === "before-commit") throw new Error("PERSISTENCE_FAULT");
    return { state: decision.state, reason: decision.reason };
  });
  } catch (error) {
    if (isUnique(error)) throw new Error("EVIDENCE_REPLAY");
    throw error;
  }
  const fresh = await findById(db, input.orderId);
  if (!fresh) throw new Error("ORDER_NOT_FOUND");
  return { order: viewOf(fresh), state: outcome.state, reason: outcome.reason };
}

async function writeObligations(
  tx: Pick<PrismaClient, "$executeRaw">,
  orderId: string,
  snapshot: SimulatedSnapshot
): Promise<void> {
  const lines: Array<{ account: string; direction: string; actorRef: string; units: string }> = [
    { account: ACCOUNT_SALES, direction: "debit", actorRef: "", units: snapshot.grossUnits },
    {
      account: ACCOUNT_PROTOCOL_PAYABLE,
      direction: "credit",
      actorRef: snapshot.treasuryActorRef,
      units: snapshot.protocolFeeUnits,
    },
  ];
  for (const participant of snapshot.participants) {
    lines.push({
      account: ACCOUNT_CREATIVE_PAYABLE,
      direction: "credit",
      actorRef: participant.actorRef,
      units: participant.units,
    });
  }
  let credits = 0n;
  for (const line of lines) {
    if (line.direction === "credit") credits += BigInt(line.units);
    await tx.$executeRaw`
      INSERT INTO sim_ledger_entry (
        id, order_id, account, direction, actor_ref, units, asset_id, decimals, simulation, withdrawable
      ) VALUES (
        ${`simled:${orderId}:${line.account}:${line.direction}:${line.actorRef}`},
        ${orderId}, ${line.account}, ${line.direction}, ${line.actorRef}, ${line.units},
        ${snapshot.assetId}, ${snapshot.decimals}, ${true}, ${false}
      )
    `;
  }
  if (credits !== BigInt(snapshot.grossUnits)) throw new Error("GROSS_NOT_CONSERVED");
}

export async function reconcileSimulatedOrder(
  db: PrismaClient,
  input: { env: SimulationEnv; orderId: string; actorRef: string; now?: Date }
): Promise<{ state: string; detail: string }> {
  await assertIsolatedDatabase(db, input.env);
  const order = await readSimulatedPurchaseOrder(db, input);
  const lines = await db.$queryRaw<Array<{ direction: string; units: string; account: string }>>`
    SELECT direction, units, account FROM sim_ledger_entry WHERE order_id = ${order.orderId}
  `;
  let debits = 0n;
  let credits = 0n;
  for (const line of lines) {
    const units = BigInt(line.units);
    if (line.direction === "debit" && line.account === ACCOUNT_SALES) debits += units;
    if (line.direction === "credit") credits += units;
  }
  const gross = BigInt(order.grossUnits);
  const matched = lines.length > 0 && debits === gross && credits === gross;
  const state = matched ? SIMULATED_RECONCILIATION_MATCHED : SIMULATED_RECONCILIATION_EXCEPTION;
  const detail = matched ? "GROSS_CONSERVED" : "GROSS_MISMATCH";
  await db.$executeRaw`
    INSERT INTO sim_reconciliation (id, order_id, state, detail, created_at)
    VALUES (${`simrecon:${randomUUID()}`}, ${order.orderId}, ${state}, ${detail}, ${input.now ?? new Date()})
  `;
  return { state, detail };
}

export async function simulatedLedgerSummary(
  db: Sql,
  env: SimulationEnv,
  orderId: string
): Promise<{ entries: number; availableUnits: "0"; withdrawable: false }> {
  await assertIsolatedDatabase(db, env);
  return {
    entries: await ledgerCount(db, orderId),
    availableUnits: "0",
    withdrawable: false,
  };
}

export async function accessDecision(
  db: Sql,
  env: SimulationEnv,
  orderId: string
): Promise<typeof SIMULATED_ACCESS_WITHHELD> {
  await assertIsolatedDatabase(db, env);
  const rows = await db.$queryRaw<Array<{ state: string }>>`
    SELECT state FROM sim_access_decision WHERE order_id = ${orderId}
  `;
  if (rows[0] && rows[0].state !== SIMULATED_ACCESS_WITHHELD) {
    throw new Error("ACCESS_STATE_FORBIDDEN");
  }
  return SIMULATED_ACCESS_WITHHELD;
}
