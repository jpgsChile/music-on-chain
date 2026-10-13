import type { Prisma, PrismaClient } from "@prisma/client";
import { FanEconomyError } from "@/lib/domain/fanEconomy/errors";
import { publicationTargetAllowed, sanitizeOutboxError, UNCONFIGURED_TARGET } from "@/lib/fan-economy/outbox/intent";

export const MAX_PUBLICATION_ATTEMPTS = 5;
export const MAX_MANUAL_RECOVERIES = 3;
export const LEASE_MS = 30_000;
export const DUE_BATCH_LIMIT = 10;

export type OutboxState =
  | "PENDING"
  | "PROCESSING"
  | "SUBMITTED"
  | "CONFIRMED"
  | "RETRYABLE_FAILURE"
  | "PERMANENT_CONFLICT";

export type ChainCommitment = {
  status: "committed" | "locked" | "reversed";
  materializationHash: string | null;
  distributionHash: string;
};

export type PublicationChain = {
  getRedemption(redemptionId: string): Promise<ChainCommitment | null>;
  lockRedemption(input: {
    redemptionId: string;
    revenueId: string;
    distributionHash: string;
  }): Promise<{
    transactionHash?: string;
    ledger?: number;
    status: "locked" | "unknown";
    materializationHash: string | null;
  }>;
};

type IntentRow = {
  id: string;
  operation: string;
  network: string;
  contractId: string;
  redemptionId: string;
  revenueId: string;
  economicHash: string;
  distributionHash: string;
  payloadHash: string;
  payload: unknown;
  state: string;
  attemptCount: number;
  nextAttemptAt: Date;
  transactionHash: string | null;
  leaseUntil: Date | null;
  version: number;
};

function same(left: string | null | undefined, right: string): boolean {
  return (left ?? "").trim().toLowerCase() === right.trim().toLowerCase();
}

function backoff(attempt: number, now: Date): Date {
  const delay = Math.min(60_000, 1_000 * 2 ** Math.max(0, attempt - 1));
  return new Date(now.getTime() + delay);
}

function storedPayloadHash(row: IntentRow): string | null {
  if (!row.payload || typeof row.payload !== "object") return null;
  const payload = row.payload as { economicHash?: string; distributionHash?: string; operation?: string };
  if (payload.operation !== row.operation) return null;
  if (payload.economicHash !== row.economicHash || payload.distributionHash !== row.distributionHash) return null;
  return row.payloadHash;
}

async function claim(
  client: PrismaClient,
  redemptionId: string,
  workerId: string,
  now: Date,
  target?: { network: string; contractId: string }
): Promise<IntentRow | null> {
  return client.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM "SorobanPublicationIntent" WHERE "redemptionId" = ${redemptionId} FOR UPDATE
    `;
    if (!locked[0]) return null;
    const current = await tx.sorobanPublicationIntent.findUnique({ where: { id: locked[0].id } });
    if (!current) return null;
    if (current.state === "CONFIRMED" || current.state === "PERMANENT_CONFLICT") return null;
    if (current.state === "RETRYABLE_FAILURE" && current.attemptCount >= MAX_PUBLICATION_ATTEMPTS) return null;
    const leaseHeld =
      current.state === "PROCESSING" &&
      current.leaseUntil != null &&
      current.leaseUntil.getTime() > now.getTime() &&
      current.leaseOwner !== workerId;
    if (leaseHeld) return null;
    const waiting =
      (current.state === "PENDING" || current.state === "RETRYABLE_FAILURE" || current.state === "SUBMITTED") &&
      current.nextAttemptAt.getTime() > now.getTime();
    if (waiting) return null;
    let network = current.network;
    let contractId = current.contractId;
    if (target && network === UNCONFIGURED_TARGET && contractId === UNCONFIGURED_TARGET) {
      if (!publicationTargetAllowed(target)) {
        await tx.sorobanPublicationIntent.update({
          where: { id: current.id },
          data: {
            state: "PERMANENT_CONFLICT",
            lastError: "NETWORK_FORBIDDEN",
            leaseOwner: null,
            leaseUntil: null,
            version: { increment: 1 },
          },
        });
        return null;
      }
      network = target.network;
      contractId = target.contractId;
    } else if (
      target &&
      network !== UNCONFIGURED_TARGET &&
      (network !== target.network || contractId !== target.contractId)
    ) {
      await tx.sorobanPublicationIntent.update({
        where: { id: current.id },
        data: {
          state: "PERMANENT_CONFLICT",
          lastError: "TARGET_CONFLICT",
          leaseOwner: null,
          leaseUntil: null,
          version: { increment: 1 },
        },
      });
      return null;
    }
    const updated = await tx.sorobanPublicationIntent.update({
      where: { id: current.id },
      data: {
        state: "PROCESSING",
        network,
        contractId,
        leaseOwner: workerId,
        leaseUntil: new Date(now.getTime() + LEASE_MS),
        version: { increment: 1 },
      },
    });
    return {
      id: updated.id,
      operation: updated.operation,
      network: updated.network,
      contractId: updated.contractId,
      redemptionId: updated.redemptionId,
      revenueId: updated.revenueId,
      economicHash: updated.economicHash,
      distributionHash: updated.distributionHash,
      payloadHash: updated.payloadHash,
      payload: updated.payload,
      state: current.state,
      attemptCount: updated.attemptCount,
      nextAttemptAt: updated.nextAttemptAt,
      transactionHash: updated.transactionHash,
      leaseUntil: updated.leaseUntil,
      version: updated.version,
    };
  });
}

async function markEvidence(
  client: PrismaClient,
  row: IntentRow,
  data: { state: "confirmed" | "failed" | "pending" | "submitting"; lastError: string | null; transactionHash?: string | null; ledger?: number | null }
) {
  const existing = await client.economicChainEvidence.findUnique({
    where: { network_contractId_redemptionId: { network: row.network, contractId: row.contractId, redemptionId: row.redemptionId } },
  });
  if (existing?.state === "confirmed" && data.state !== "confirmed") return;
  const shared = {
    state: data.state,
    lastError: data.lastError,
    transactionHash: data.transactionHash ?? existing?.transactionHash ?? null,
    ledger: data.ledger ?? existing?.ledger ?? null,
    materializationHash: row.economicHash,
    publishedAt: data.state === "confirmed" ? new Date() : existing?.publishedAt ?? null,
  };
  if (!existing) {
    if (row.network === UNCONFIGURED_TARGET || row.contractId === UNCONFIGURED_TARGET) return;
    await client.economicChainEvidence.create({
      data: {
        id: `evidence:${row.network}:${row.contractId}:${row.redemptionId}`,
        redemptionId: row.redemptionId,
        revenueId: row.revenueId,
        network: row.network,
        contractId: row.contractId,
        ...shared,
      },
    });
    return;
  }
  await client.economicChainEvidence.update({ where: { id: existing.id }, data: shared });
}

async function settleOwned(
  client: PrismaClient,
  row: IntentRow,
  workerId: string,
  data: Prisma.SorobanPublicationIntentUpdateManyMutationInput
): Promise<boolean> {
  const result = await client.sorobanPublicationIntent.updateMany({
    where: { id: row.id, version: row.version, leaseOwner: workerId },
    data: { ...data, leaseOwner: null, leaseUntil: null, version: { increment: 1 } },
  });
  return result.count === 1;
}

async function renewLease(
  client: PrismaClient,
  row: IntentRow,
  workerId: string,
  now: Date
): Promise<IntentRow | null> {
  const leaseUntil = new Date(now.getTime() + LEASE_MS);
  const result = await client.sorobanPublicationIntent.updateMany({
    where: { id: row.id, version: row.version, leaseOwner: workerId },
    data: { leaseUntil, version: { increment: 1 } },
  });
  if (result.count !== 1) return null;
  return { ...row, version: row.version + 1, leaseUntil };
}

async function currentState(client: PrismaClient, redemptionId: string): Promise<{ state: OutboxState; submitted: false }> {
  const current = await client.sorobanPublicationIntent.findUnique({ where: { redemptionId } });
  return { state: (current?.state as OutboxState) ?? "PENDING", submitted: false };
}

function matchingLock(chain: ChainCommitment | null, row: IntentRow): boolean {
  return chain?.status === "locked" && same(chain.materializationHash, row.economicHash);
}

export async function processPublicationIntent(input: {
  client: PrismaClient;
  redemptionId: string;
  chain: PublicationChain | null;
  workerId?: string;
  now?: Date;
  target?: { network: string; contractId: string };
}): Promise<{ state: OutboxState; submitted: boolean }> {
  const now = input.now ?? new Date();
  const workerId = input.workerId ?? `worker:${createWorker()}`;
  const claimed = await claim(input.client, input.redemptionId, workerId, now, input.target);
  if (!claimed) {
    const current = await input.client.sorobanPublicationIntent.findUnique({ where: { redemptionId: input.redemptionId } });
    return { state: (current?.state as OutboxState) ?? "PENDING", submitted: false };
  }
  if (storedPayloadHash(claimed) == null) {
    const wrote = await settleOwned(input.client, claimed, workerId, { state: "PERMANENT_CONFLICT", lastError: "PAYLOAD_IMMUTABILITY" });
    return wrote ? { state: "PERMANENT_CONFLICT", submitted: false } : currentState(input.client, input.redemptionId);
  }
  if (!input.chain || claimed.network === UNCONFIGURED_TARGET || claimed.contractId === UNCONFIGURED_TARGET) {
    const wrote = await settleOwned(input.client, claimed, workerId, {
      state: "RETRYABLE_FAILURE",
      lastError: "TARGET_UNCONFIGURED",
      nextAttemptAt: backoff(1, now),
    });
    return wrote ? { state: "RETRYABLE_FAILURE", submitted: false } : currentState(input.client, input.redemptionId);
  }
  let owned = await renewLease(input.client, claimed, workerId, now);
  if (!owned) return currentState(input.client, input.redemptionId);
  let chain: ChainCommitment | null = null;
  try {
    chain = await input.chain.getRedemption(owned.redemptionId);
  } catch (error) {
    return failRetry(input.client, owned, workerId, now, sanitizeOutboxError(error));
  }
  if (matchingLock(chain, owned)) {
    const wrote = await confirm(input.client, owned, workerId, owned.transactionHash, null);
    return wrote ? { state: "CONFIRMED", submitted: false } : currentState(input.client, input.redemptionId);
  }
  if (chain?.status === "locked") {
    const wrote = await conflict(input.client, owned, workerId);
    return wrote ? { state: "PERMANENT_CONFLICT", submitted: false } : currentState(input.client, input.redemptionId);
  }
  if (owned.attemptCount >= MAX_PUBLICATION_ATTEMPTS) {
    const wrote = await settleOwned(input.client, owned, workerId, {
      state: "RETRYABLE_FAILURE",
      lastError: "ATTEMPTS_EXHAUSTED",
      nextAttemptAt: new Date("9999-01-01T00:00:00.000Z"),
    });
    return wrote ? { state: "RETRYABLE_FAILURE", submitted: false } : currentState(input.client, input.redemptionId);
  }
  owned = await renewLease(input.client, owned, workerId, now);
  if (!owned) return currentState(input.client, input.redemptionId);
  let receipt: Awaited<ReturnType<PublicationChain["lockRedemption"]>>;
  try {
    receipt = await input.chain.lockRedemption({
      redemptionId: owned.redemptionId,
      revenueId: owned.revenueId,
      distributionHash: owned.distributionHash,
    });
  } catch (error) {
    const message = sanitizeOutboxError(error);
    const wrote = await settleOwned(input.client, owned, workerId, {
      state: "SUBMITTED",
      lastError: message,
      attemptCount: { increment: 1 },
      nextAttemptAt: backoff(owned.attemptCount + 1, now),
    });
    if (!wrote) return currentState(input.client, input.redemptionId);
    await markEvidence(input.client, owned, { state: "submitting", lastError: message });
    return { state: "SUBMITTED", submitted: false };
  }
  const locked = receipt.status === "locked" && same(receipt.materializationHash, owned.economicHash);
  if (receipt.status === "unknown" || !locked) {
    if (receipt.status === "locked" && !same(receipt.materializationHash, owned.economicHash)) {
      const wrote = await conflict(input.client, owned, workerId);
      return wrote ? { state: "PERMANENT_CONFLICT", submitted: true } : currentState(input.client, input.redemptionId);
    }
    const wrote = await settleOwned(input.client, owned, workerId, {
      state: "SUBMITTED",
      transactionHash: receipt.transactionHash ?? null,
      lastError: "RPC_UNKNOWN",
      attemptCount: { increment: 1 },
      nextAttemptAt: now,
    });
    if (!wrote) return currentState(input.client, input.redemptionId);
    await markEvidence(input.client, owned, {
      state: "submitting",
      lastError: "RPC_UNKNOWN",
      transactionHash: receipt.transactionHash ?? null,
      ledger: receipt.ledger ?? null,
    });
    return { state: "SUBMITTED", submitted: true };
  }
  const wrote = await confirm(input.client, owned, workerId, receipt.transactionHash ?? null, receipt.ledger ?? null);
  return wrote ? { state: "CONFIRMED", submitted: true } : currentState(input.client, input.redemptionId);
}

async function confirm(
  client: PrismaClient,
  row: IntentRow,
  workerId: string,
  transactionHash: string | null,
  ledger: number | null
): Promise<boolean> {
  const wrote = await settleOwned(client, row, workerId, { state: "CONFIRMED", transactionHash, lastError: null });
  if (!wrote) return false;
  await markEvidence(client, row, { state: "confirmed", lastError: null, transactionHash, ledger });
  return true;
}

async function conflict(client: PrismaClient, row: IntentRow, workerId: string): Promise<boolean> {
  const wrote = await settleOwned(client, row, workerId, { state: "PERMANENT_CONFLICT", lastError: "PAYLOAD_CONFLICT" });
  if (!wrote) return false;
  await markEvidence(client, row, { state: "failed", lastError: "PAYLOAD_CONFLICT" });
  return true;
}

async function failRetry(
  client: PrismaClient,
  row: IntentRow,
  workerId: string,
  now: Date,
  lastError: string
): Promise<{ state: OutboxState; submitted: false }> {
  const attempts = row.attemptCount + 1;
  if (attempts >= MAX_PUBLICATION_ATTEMPTS) {
    const wrote = await settleOwned(client, row, workerId, {
      state: "RETRYABLE_FAILURE",
      lastError: "ATTEMPTS_EXHAUSTED",
      attemptCount: attempts,
      nextAttemptAt: new Date("9999-01-01T00:00:00.000Z"),
    });
    return wrote ? { state: "RETRYABLE_FAILURE", submitted: false } : currentState(client, row.redemptionId);
  }
  const wrote = await settleOwned(client, row, workerId, {
    state: "RETRYABLE_FAILURE",
    lastError,
    attemptCount: attempts,
    nextAttemptAt: backoff(attempts, now),
  });
  if (!wrote) return currentState(client, row.redemptionId);
  await markEvidence(client, row, { state: "failed", lastError });
  return { state: "RETRYABLE_FAILURE", submitted: false };
}

function createWorker(): string {
  return Math.random().toString(36).slice(2, 10);
}

export function operatorAllowed(actorRef: string, env: Record<string, string | undefined> = process.env): boolean {
  const allowed = (env.MOC_RECONCILIATION_OPERATORS ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
  return allowed.includes(actorRef);
}

/** Requeues the stored payload. It does not accept a replacement transaction or payload. */
export async function recoverPublicationIntent(input: {
  client: PrismaClient;
  redemptionId: string;
  actorRef: string;
  env?: Record<string, string | undefined>;
}): Promise<{ state: OutboxState }> {
  const redemption = await input.client.redemption.findUnique({ where: { id: input.redemptionId } });
  if (!redemption) throw new FanEconomyError("FORBIDDEN");
  const owner = redemption.fanActorRef === input.actorRef;
  if (!owner && !operatorAllowed(input.actorRef, input.env)) throw new FanEconomyError("FORBIDDEN");
  const intent = await input.client.sorobanPublicationIntent.findUnique({ where: { redemptionId: input.redemptionId } });
  if (!intent) throw new FanEconomyError("OUTBOX_NOT_FOUND");
  if (intent.state === "PERMANENT_CONFLICT") throw new FanEconomyError("PAYLOAD_CONFLICT");
  if (intent.state === "CONFIRMED") return { state: "CONFIRMED" };
  const now = new Date();
  if (intent.state === "PROCESSING" && intent.leaseUntil != null && intent.leaseUntil.getTime() > now.getTime()) {
    throw new FanEconomyError("LEASE_HELD");
  }
  if (intent.recoveryCount >= MAX_MANUAL_RECOVERIES) throw new FanEconomyError("RECOVERY_EXHAUSTED");
  await input.client.sorobanPublicationIntent.update({
    where: { id: intent.id },
    data: {
      state: "PENDING",
      attemptCount: 0,
      nextAttemptAt: now,
      lastError: null,
      leaseOwner: null,
      leaseUntil: null,
      recoveryCount: { increment: 1 },
      version: { increment: 1 },
    },
  });
  return { state: "PENDING" };
}

/**
 * Processes a bounded batch of due intents. This is the operator entry point
 * for a single server process. It is not a production cron and it does not
 * register a scheduler.
 */
export async function processDuePublicationIntents(input: {
  client: PrismaClient;
  chain: PublicationChain | null;
  target?: { network: string; contractId: string };
  limit?: number;
  now?: Date;
  workerId?: string;
}): Promise<{ processed: number; states: OutboxState[] }> {
  const now = input.now ?? new Date();
  const limit = Math.min(DUE_BATCH_LIMIT, Math.max(1, input.limit ?? DUE_BATCH_LIMIT));
  const due = await input.client.sorobanPublicationIntent.findMany({
    where: {
      OR: [
        { state: { in: ["PENDING", "RETRYABLE_FAILURE", "SUBMITTED"] }, nextAttemptAt: { lte: now } },
        { state: "PROCESSING", OR: [{ leaseUntil: null }, { leaseUntil: { lt: now } }] },
      ],
    },
    orderBy: { nextAttemptAt: "asc" },
    take: limit,
    select: { redemptionId: true },
  });
  const states: OutboxState[] = [];
  for (const row of due) {
    const result = await processPublicationIntent({
      client: input.client,
      redemptionId: row.redemptionId,
      chain: input.chain,
      target: input.target,
      now,
      workerId: input.workerId ? `${input.workerId}:${row.redemptionId}` : undefined,
    });
    states.push(result.state);
  }
  return { processed: states.length, states };
}

export async function noteOutboxConfirmed(
  tx: Prisma.TransactionClient,
  input: { redemptionId: string; materializationHash: string; transactionHash: string }
): Promise<void> {
  const intent = await tx.sorobanPublicationIntent.findUnique({ where: { redemptionId: input.redemptionId } });
  if (!intent || intent.state === "CONFIRMED") return;
  if (intent.economicHash.toLowerCase() !== input.materializationHash.toLowerCase()) {
    await tx.sorobanPublicationIntent.update({
      where: { id: intent.id },
      data: { state: "PERMANENT_CONFLICT", lastError: "PAYLOAD_CONFLICT", leaseOwner: null, leaseUntil: null, version: { increment: 1 } },
    });
    return;
  }
  await tx.sorobanPublicationIntent.update({
    where: { id: intent.id },
    data: {
      state: "CONFIRMED",
      transactionHash: input.transactionHash,
      lastError: null,
      leaseOwner: null,
      leaseUntil: null,
      version: { increment: 1 },
    },
  });
}
