import { getAddress, type Address, type Hex } from "viem";
import { hashRecipientLines, type RecipientLine } from "./eip712";

export type ObservedTransfer = {
  logIndex: number;
  token: Address;
  from: Address;
  to: Address;
  amount: bigint;
};

export type PurchaseObservation = {
  chainId: number;
  transactionHash: Hex;
  purchaseContract: Address;
  purchaseLogIndex: number;
  orderId: Hex;
  payer: Address;
  token: Address;
  grossAmount: bigint;
  recipientsHash: Hex;
};

export type AttributedLine = {
  account: Address;
  amount: bigint;
  logIndex: number;
  key: string;
};

export type Attribution =
  | {
      ok: true;
      purchaseKey: string;
      purchaseLogKey: string;
      lines: AttributedLine[];
    }
  | { ok: false; reason: string };

/**
 * Matches one atomic purchase to Transfer logs in the same transaction.
 * A transaction hash alone is not an identity: each log index is consumed once.
 * This function does not write revenue, entitlements, or evidence.
 */
export function attributeAtomicPurchase(input: {
  observation: PurchaseObservation;
  transfers: readonly ObservedTransfer[];
  lines: readonly RecipientLine[];
  usedKeys: ReadonlySet<string>;
}): Attribution {
  const { observation, transfers, lines, usedKeys } = input;
  const purchaseContract = getAddress(observation.purchaseContract);
  const token = getAddress(observation.token);
  const payer = getAddress(observation.payer);

  if (lines.length === 0) return { ok: false, reason: "NO_LINES" };
  if (lines.length > 16) return { ok: false, reason: "TOO_MANY_LINES" };

  let sum = 0n;
  let previous = 0n;
  for (let i = 0; i < lines.length; i++) {
    const account = getAddress(lines[i].account);
    const amount = lines[i].amount;
    if (account === "0x0000000000000000000000000000000000000000") {
      return { ok: false, reason: "ZERO_ACCOUNT" };
    }
    if (account.toLowerCase() === purchaseContract.toLowerCase()) {
      return { ok: false, reason: "CONTRACT_RECIPIENT" };
    }
    if (amount <= 0n) return { ok: false, reason: "ZERO_AMOUNT" };
    const asInt = BigInt(account);
    if (i > 0 && asInt <= previous) return { ok: false, reason: "UNORDERED_OR_DUPLICATE" };
    previous = asInt;
    sum += amount;
  }
  if (sum !== observation.grossAmount) return { ok: false, reason: "SUM_MISMATCH" };

  const listed = hashRecipientLines(lines);
  if (listed.toLowerCase() !== observation.recipientsHash.toLowerCase()) {
    return { ok: false, reason: "RECIPIENTS_HASH" };
  }

  const purchaseKey = orderKey(observation.chainId, purchaseContract, observation.orderId);
  const purchaseLogKey = logKey(
    observation.chainId,
    observation.transactionHash,
    observation.purchaseLogIndex,
  );
  if (usedKeys.has(purchaseKey) || usedKeys.has(purchaseLogKey)) {
    return { ok: false, reason: "DUPLICATE_PURCHASE" };
  }

  const consumed = new Set<number>();
  const pull = transfers.find((transfer) => {
    const key = logKey(observation.chainId, observation.transactionHash, transfer.logIndex);
    return (
      !usedKeys.has(key) &&
      !consumed.has(transfer.logIndex) &&
      transfer.logIndex !== observation.purchaseLogIndex &&
      same(transfer.token, token) &&
      same(transfer.from, payer) &&
      same(transfer.to, purchaseContract) &&
      transfer.amount === observation.grossAmount
    );
  });
  if (!pull) return { ok: false, reason: "MISSING_PULL" };
  consumed.add(pull.logIndex);

  const attributed: AttributedLine[] = [];
  for (const line of lines) {
    const account = getAddress(line.account);
    const credit = transfers.find((transfer) => {
      const key = logKey(observation.chainId, observation.transactionHash, transfer.logIndex);
      return (
        !usedKeys.has(key) &&
        !consumed.has(transfer.logIndex) &&
        transfer.logIndex !== observation.purchaseLogIndex &&
        same(transfer.token, token) &&
        same(transfer.from, purchaseContract) &&
        same(transfer.to, account) &&
        transfer.amount === line.amount
      );
    });
    if (!credit) return { ok: false, reason: "MISSING_CREDIT" };
    consumed.add(credit.logIndex);
    attributed.push({
      account,
      amount: line.amount,
      logIndex: credit.logIndex,
      key: logKey(observation.chainId, observation.transactionHash, credit.logIndex),
    });
  }

  return {
    ok: true,
    purchaseKey,
    purchaseLogKey,
    lines: attributed,
  };
}

export function orderKey(chainId: number, purchaseContract: Address, orderId: Hex): string {
  return `${chainId}:${purchaseContract.toLowerCase()}:${orderId.toLowerCase()}`;
}

export function logKey(chainId: number, transactionHash: Hex, logIndex: number): string {
  return `${chainId}:${transactionHash.toLowerCase()}:${logIndex}`;
}

function same(left: Address, right: Address): boolean {
  return left.toLowerCase() === right.toLowerCase();
}
