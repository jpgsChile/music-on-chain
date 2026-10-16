import {
  decodeEventLog,
  encodeEventTopics,
  erc20Abi,
  getAddress,
  type Address,
  type Hex,
} from "viem";
import { decodeAtomicPurchaseExecuted, mocAtomicPurchaseAbi } from "../atomicPurchase/interface";
import type { SyntheticLog } from "./types";

export type DecodedTransfer = {
  logIndex: number;
  token: Address;
  from: Address;
  to: Address;
  amount: bigint;
  transactionHash: Hex;
  blockHash: Hex;
};

export type DecodedPurchaseEvent = {
  logIndex: number;
  contract: Address;
  orderId: Hex;
  snapshotHash: Hex;
  payer: Address;
  token: Address;
  grossAmount: bigint;
  recipientsHash: Hex;
  policyVersion: number;
  policyIdHash: Hex;
  transactionHash: Hex;
  blockHash: Hex;
  blockNumber: bigint;
};

const transferTopic = encodeEventTopics({
  abi: erc20Abi,
  eventName: "Transfer",
})[0] as Hex;

const purchaseTopic = encodeEventTopics({
  abi: mocAtomicPurchaseAbi,
  eventName: "AtomicPurchaseExecuted",
})[0] as Hex;

export function isTransferTopic(topic: Hex | undefined): boolean {
  return topic !== undefined && topic.toLowerCase() === transferTopic.toLowerCase();
}

export function isPurchaseTopic(topic: Hex | undefined): boolean {
  return topic !== undefined && topic.toLowerCase() === purchaseTopic.toLowerCase();
}

export function tryDecodeTransfer(log: SyntheticLog): DecodedTransfer | null {
  if (!isTransferTopic(log.topics[0])) return null;
  try {
    const decoded = decodeEventLog({
      abi: erc20Abi,
      eventName: "Transfer",
      topics: log.topics,
      data: log.data,
    });
    const args = decoded.args as { from: Address; to: Address; value: bigint };
    return {
      logIndex: log.logIndex,
      token: getAddress(log.address),
      from: getAddress(args.from),
      to: getAddress(args.to),
      amount: args.value,
      transactionHash: log.transactionHash,
      blockHash: log.blockHash,
    };
  } catch {
    return null;
  }
}

export function tryDecodePurchaseEvent(log: SyntheticLog): DecodedPurchaseEvent | null {
  if (!isPurchaseTopic(log.topics[0])) return null;
  try {
    const decoded = decodeAtomicPurchaseExecuted({
      topics: log.topics,
      data: log.data,
    });
    const args = decoded.args as unknown as {
      orderId: Hex;
      snapshotHash: Hex;
      payer: Address;
      token: Address;
      grossAmount: bigint;
      recipientsHash: Hex;
      policyVersion: number;
      policyIdHash: Hex;
    };
    return {
      logIndex: log.logIndex,
      contract: getAddress(log.address),
      orderId: args.orderId,
      snapshotHash: args.snapshotHash,
      payer: getAddress(args.payer),
      token: getAddress(args.token),
      grossAmount: args.grossAmount,
      recipientsHash: args.recipientsHash,
      policyVersion: Number(args.policyVersion),
      policyIdHash: args.policyIdHash,
      transactionHash: log.transactionHash,
      blockHash: log.blockHash,
      blockNumber: log.blockNumber,
    };
  } catch {
    return null;
  }
}

export function decodeAuthorizedTransfers(
  logs: readonly SyntheticLog[],
  expectedToken: Address,
): DecodedTransfer[] {
  const token = getAddress(expectedToken);
  const out: DecodedTransfer[] = [];
  for (const log of logs) {
    const transfer = tryDecodeTransfer(log);
    if (!transfer) continue;
    if (transfer.token.toLowerCase() !== token.toLowerCase()) continue;
    out.push(transfer);
  }
  return out;
}

export function listPurchaseEvents(
  logs: readonly SyntheticLog[],
  authorizedContract: Address,
): DecodedPurchaseEvent[] {
  const contract = getAddress(authorizedContract);
  const out: DecodedPurchaseEvent[] = [];
  for (const log of logs) {
    const event = tryDecodePurchaseEvent(log);
    if (!event) continue;
    if (event.contract.toLowerCase() !== contract.toLowerCase()) continue;
    out.push(event);
  }
  return out.sort((a, b) => a.logIndex - b.logIndex);
}
