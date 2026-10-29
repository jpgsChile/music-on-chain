import { createHash, randomUUID } from "node:crypto";
import { getAddress, keccak256, toBytes, type Address, type Hex } from "viem";
import { allocateByBps } from "@/lib/domain/economics/rounding";
import {
  MOC_PRODUCT_FEE_POLICY_V1,
  MOC_PRODUCT_FEE_POLICY_V2,
  type ProtocolFeePolicy,
} from "@/lib/domain/economics/policy";
import { hashRecipientLines, type RecipientLine } from "@/lib/domain/payments/atomicPurchase/eip712";
import { BASE_MAINNET_CHAIN_ID } from "@/lib/domain/economics/execution/base/sepoliaGuard";

export const LOCAL_EVM_CHAIN_ID = 31337;
const ZERO = "0x0000000000000000000000000000000000000000";

export type PilotParticipant = {
  actorRef: string;
  wallet: string | null;
  /** Share of the creative pool. The pool shares must sum to 10000. */
  poolBps: number;
  consent: "granted" | "missing";
};

export type ServerReleaseQuote = {
  releaseId: string;
  workId: string;
  bandId: string;
  title: string;
  artistActorRef: string;
  priceMinor: bigint;
  decimals: number;
  chainId: number;
  token: string;
  policy: ProtocolFeePolicy;
  policyScope: "current-sales" | "historical-snapshot";
  participants: PilotParticipant[];
  treasuryActorRef: string;
  treasuryWallet: string | null;
  protectedAssetId: string;
};

export type BrowserPurchaseClaim = {
  priceMinor?: bigint;
  chainId?: number;
  token?: string;
  recipients?: readonly unknown[];
};

export type PilotOrder = {
  orderRef: string;
  idempotencyKey: string;
  buyerActorRef: string;
  payer: Address | null;
  quote: ServerReleaseQuote;
  gross: bigint;
  mocFee: bigint;
  creativePool: bigint;
  lines: RecipientLine[];
  lineActors: { actorRef: string; account: Address; amount: bigint; role: "creative" | "protocol" }[];
  orderId: Hex;
  snapshotHash: Hex;
  recipientsHash: Hex;
  policyIdHash: Hex;
  expiresAt: bigint;
  status: "OPEN" | "EXPIRED" | "REJECTED";
};

export function assertBrowserCannotSetEconomics(
  browser: BrowserPurchaseClaim,
  server: ServerReleaseQuote,
): void {
  if (browser.recipients !== undefined) throw new Error("BROWSER_RECIPIENTS_FORBIDDEN");
  if (browser.priceMinor !== undefined && browser.priceMinor !== server.priceMinor) {
    throw new Error("PRICE_MISMATCH");
  }
  if (browser.chainId !== undefined && browser.chainId !== server.chainId) {
    throw new Error("CHAIN_MISMATCH");
  }
  if (browser.token !== undefined && browser.token.toLowerCase() !== server.token.toLowerCase()) {
    throw new Error("TOKEN_MISMATCH");
  }
}

export function buildPilotOrder(input: {
  quote: ServerReleaseQuote;
  buyerActorRef: string;
  idempotencyKey: string;
  nowSeconds: bigint;
  ttlSeconds?: bigint;
  browser?: BrowserPurchaseClaim;
  payer?: string | null;
}): PilotOrder {
  const quote = input.quote;
  if (input.browser) assertBrowserCannotSetEconomics(input.browser, quote);
  assertQuote(quote);
  if (!input.buyerActorRef.startsWith("moc:actor:")) throw new Error("BUYER_ACTOR_INVALID");
  if (!input.idempotencyKey.trim()) throw new Error("IDEMPOTENCY_KEY_REQUIRED");

  const fee = (quote.priceMinor * BigInt(quote.policy.protocolFeeBps)) / 10_000n;
  const pool = quote.priceMinor - fee;
  if (fee <= 0n || pool <= 0n) throw new Error("TREASURY_LINE_ZERO");

  const creative = allocateByBps(
    pool,
    quote.participants.map((row) => ({
      actorRef: row.actorRef,
      bps: row.poolBps,
      source: { kind: "participation" as const },
    })),
  );

  const treasury = getAddress(quote.treasuryWallet as string);
  const lineActors: PilotOrder["lineActors"] = [];
  for (const row of creative) {
    const participant = quote.participants.find((item) => item.actorRef === row.actorRef);
    if (!participant?.wallet) throw new Error("BENEFICIARY_WALLET_MISSING");
    if (row.units <= 0n) throw new Error("ZERO_LINE");
    lineActors.push({
      actorRef: row.actorRef,
      account: getAddress(participant.wallet),
      amount: row.units,
      role: "creative",
    });
  }
  lineActors.push({
    actorRef: quote.treasuryActorRef,
    account: treasury,
    amount: fee,
    role: "protocol",
  });

  const accounts = lineActors.map((row) => row.account.toLowerCase());
  if (new Set(accounts).size !== accounts.length) throw new Error("DUPLICATE_RECIPIENT");

  const lines = [...lineActors]
    .sort((a, b) => (BigInt(a.account) < BigInt(b.account) ? -1 : 1))
    .map((row) => ({ account: row.account, amount: row.amount }));
  const sum = lines.reduce((total, row) => total + row.amount, 0n);
  if (sum !== quote.priceMinor) throw new Error("SUM_MISMATCH");

  const orderRef = `pilot:${randomUUID()}`;
  const snapshotHash = hashSnapshot(quote, fee, pool, lines);
  const expiresAt = input.nowSeconds + (input.ttlSeconds ?? 900n);
  const expired = expiresAt < input.nowSeconds;
  return {
    orderRef,
    idempotencyKey: input.idempotencyKey,
    buyerActorRef: input.buyerActorRef,
    payer: input.payer ? getAddress(input.payer) : null,
    quote,
    gross: quote.priceMinor,
    mocFee: fee,
    creativePool: pool,
    lines,
    lineActors,
    orderId: keccak256(toBytes(orderRef)),
    snapshotHash,
    recipientsHash: hashRecipientLines(lines),
    policyIdHash: keccak256(toBytes(quote.policy.policyId)),
    expiresAt,
    status: expired ? "EXPIRED" : "OPEN",
  };
}

export function rejectIfExpired(order: PilotOrder, nowSeconds: bigint): PilotOrder {
  if (nowSeconds > order.expiresAt) return { ...order, status: "EXPIRED" };
  return order;
}

export function assertSnapshotUnchanged(order: PilotOrder, snapshotHash: Hex): void {
  if (snapshotHash.toLowerCase() !== order.snapshotHash.toLowerCase()) {
    throw new Error("SNAPSHOT_MODIFIED");
  }
}

function assertQuote(quote: ServerReleaseQuote): void {
  if (quote.chainId === BASE_MAINNET_CHAIN_ID) throw new Error("MAINNET_FORBIDDEN");
  if (quote.chainId !== LOCAL_EVM_CHAIN_ID && quote.chainId !== 84532) throw new Error("WRONG_CHAIN");
  if (quote.decimals !== 6) throw new Error("DECIMALS_REJECTED");
  if (quote.priceMinor <= 0n) throw new Error("PRICE_INVALID");
  if (!quote.treasuryActorRef.startsWith("moc:actor:") || !quote.treasuryWallet) {
    throw new Error("TREASURY_ABSENT");
  }
  if (getAddress(quote.treasuryWallet) === ZERO) throw new Error("TREASURY_ABSENT");
  getAddress(quote.token);
  if (quote.policyScope === "current-sales") {
    if (quote.policy.policyId !== MOC_PRODUCT_FEE_POLICY_V2.policyId || quote.policy.protocolFeeBps !== 1000) {
      throw new Error("POLICY_NOT_CURRENT");
    }
  } else if (quote.policy.policyId !== MOC_PRODUCT_FEE_POLICY_V1.policyId || quote.policy.protocolFeeBps !== 500) {
    throw new Error("HISTORICAL_POLICY_MISMATCH");
  }
  if (quote.participants.length === 0) throw new Error("PARTICIPATIONS_INCOMPLETE");
  const bps = quote.participants.reduce((sum, row) => sum + row.poolBps, 0);
  if (bps !== 10_000) throw new Error("PARTICIPATIONS_INCOMPLETE");
  for (const row of quote.participants) {
    if (!row.actorRef.startsWith("moc:actor:")) throw new Error("PARTICIPANT_ACTOR_INVALID");
    if (row.consent !== "granted") throw new Error("CONSENT_MISSING");
    if (!row.wallet) throw new Error("BENEFICIARY_WALLET_MISSING");
    if (getAddress(row.wallet) === ZERO) throw new Error("BENEFICIARY_WALLET_MISSING");
  }
}

function hashSnapshot(
  quote: ServerReleaseQuote,
  fee: bigint,
  pool: bigint,
  lines: readonly RecipientLine[],
): Hex {
  const body = JSON.stringify({
    bandId: quote.bandId,
    chainId: quote.chainId,
    creativePool: pool.toString(),
    decimals: quote.decimals,
    lines: lines.map((row) => ({ account: getAddress(row.account), amount: row.amount.toString() })),
    mocFee: fee.toString(),
    policyId: quote.policy.policyId,
    policyVersion: quote.policy.version,
    priceMinor: quote.priceMinor.toString(),
    protocolFeeBps: quote.policy.protocolFeeBps,
    releaseId: quote.releaseId,
    token: getAddress(quote.token),
    workId: quote.workId,
  });
  return keccak256(toBytes(createHash("sha256").update(body).digest("hex")));
}

export function rememberIdempotentOrder(
  store: Map<string, PilotOrder>,
  order: PilotOrder,
): PilotOrder {
  const key = `${order.buyerActorRef}:${order.idempotencyKey}`;
  const existing = store.get(key);
  if (!existing) {
    store.set(key, order);
    return order;
  }
  if (existing.quote.releaseId !== order.quote.releaseId || existing.gross !== order.gross) {
    throw new Error("IDEMPOTENCY_CONFLICT");
  }
  return existing;
}
