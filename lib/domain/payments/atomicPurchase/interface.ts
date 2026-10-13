import {
  decodeEventLog,
  decodeFunctionData,
  encodeEventTopics,
  encodeFunctionData,
  type Abi,
  type Address,
  type Hex,
} from "viem";
import abi from "./MOCAtomicPurchase.abi.json";
import type { PurchaseAuthorization, RecipientLine } from "./eip712";

/** ABI exported by `forge inspect MOCAtomicPurchase abi --json`. No addresses are embedded. */
export const mocAtomicPurchaseAbi = abi as Abi;

export function encodePurchaseCall(input: {
  authorization: PurchaseAuthorization;
  recipients: readonly RecipientLine[];
  v: number;
  r: Hex;
  s: Hex;
}): Hex {
  return encodeFunctionData({
    abi: mocAtomicPurchaseAbi,
    functionName: "purchase",
    args: [
      {
        orderId: input.authorization.orderId,
        snapshotHash: input.authorization.snapshotHash,
        payer: input.authorization.payer,
        token: input.authorization.token,
        grossAmount: input.authorization.grossAmount,
        expiresAt: input.authorization.expiresAt,
        recipientsHash: input.authorization.recipientsHash,
        policyVersion: input.authorization.policyVersion,
        policyIdHash: input.authorization.policyIdHash,
      },
      input.recipients.map((row) => ({ account: row.account, amount: row.amount })),
      input.v,
      input.r,
      input.s,
    ],
  });
}

export function decodePurchaseCall(data: Hex) {
  return decodeFunctionData({ abi: mocAtomicPurchaseAbi, data });
}

export function atomicPurchaseExecutedTopics(input: {
  orderId: Hex;
  payer: Address;
  token: Address;
}): Hex[] {
  return encodeEventTopics({
    abi: mocAtomicPurchaseAbi,
    eventName: "AtomicPurchaseExecuted",
    args: {
      orderId: input.orderId,
      payer: input.payer,
      token: input.token,
    },
  }) as Hex[];
}

export function decodeAtomicPurchaseExecuted(log: { topics: [Hex, ...Hex[]]; data: Hex }) {
  return decodeEventLog({
    abi: mocAtomicPurchaseAbi,
    eventName: "AtomicPurchaseExecuted",
    topics: log.topics,
    data: log.data,
  });
}
