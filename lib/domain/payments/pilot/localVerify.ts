import { getAddress, type Address, type Hex } from "viem";
import { attributeAtomicPurchase } from "@/lib/domain/payments/atomicPurchase/settlementMatch";
import {
  decodeAuthorizedTransfers,
  listPurchaseEvents,
} from "@/lib/domain/payments/evidence/decode";
import type { ExpectedPurchase, SyntheticLog } from "@/lib/domain/payments/evidence/types";
import { verifyAtomicPurchaseEvidence } from "@/lib/domain/payments/evidence/verify";
import type { ExecutionPlane } from "./recognition";
import { LOCAL_EVM_CHAIN_ID } from "./order";

export type LocalExecutionResult = {
  execution: ExecutionPlane;
  reason: string;
  scope: "LOCAL_EVM_NOT_BASE_SEPOLIA";
};

/**
 * Checks a local Ganache receipt against the server order.
 * Chain 84532 is rejected here on purpose: that chain belongs to the offline verifier.
 */
export function verifyLocalAtomicExecution(input: {
  chainId: number;
  receiptStatus: "success" | "reverted";
  transactionHash: Hex;
  blockHash: Hex;
  blockNumber: bigint;
  purchaseContract: Address;
  expected: ExpectedPurchase;
  logs: readonly SyntheticLog[];
  usedKeys?: ReadonlySet<string>;
}): LocalExecutionResult {
  const scope = "LOCAL_EVM_NOT_BASE_SEPOLIA" as const;
  if (input.chainId !== LOCAL_EVM_CHAIN_ID) {
    return { execution: "EXECUTION_REJECTED", reason: "WRONG_CHAIN", scope };
  }
  if (input.receiptStatus === "reverted") {
    return { execution: "EXECUTION_REJECTED", reason: "RECEIPT_REVERTED", scope };
  }
  const events = listPurchaseEvents(input.logs, input.purchaseContract);
  if (events.length === 0) return { execution: "EXECUTION_REJECTED", reason: "EVENT_MISSING", scope };
  if (events.length > 1) return { execution: "EXECUTION_INDETERMINATE", reason: "EVENT_AMBIGUOUS", scope };
  const event = events[0];
  if (!event) return { execution: "EXECUTION_REJECTED", reason: "EVENT_MISSING", scope };
  if (
    event.orderId.toLowerCase() !== input.expected.orderId.toLowerCase() ||
    event.snapshotHash.toLowerCase() !== input.expected.snapshotHash.toLowerCase() ||
    event.payer.toLowerCase() !== input.expected.payer.toLowerCase() ||
    event.token.toLowerCase() !== input.expected.token.toLowerCase() ||
    event.grossAmount !== input.expected.grossAmount ||
    event.recipientsHash.toLowerCase() !== input.expected.recipientsHash.toLowerCase() ||
    event.policyVersion !== input.expected.policyVersion ||
    event.policyIdHash.toLowerCase() !== input.expected.policyIdHash.toLowerCase()
  ) {
    return { execution: "EXECUTION_REJECTED", reason: "ORDER_MISMATCH", scope };
  }
  const transfers = decodeAuthorizedTransfers(input.logs, input.expected.token);
  const attributed = attributeAtomicPurchase({
    observation: {
      chainId: input.chainId,
      transactionHash: input.transactionHash,
      purchaseContract: getAddress(input.purchaseContract),
      purchaseLogIndex: event.logIndex,
      orderId: event.orderId,
      payer: event.payer,
      token: event.token,
      grossAmount: event.grossAmount,
      recipientsHash: event.recipientsHash,
    },
    transfers,
    lines: input.expected.recipients,
    usedKeys: input.usedKeys ?? new Set(),
  });
  if (!attributed.ok) {
    return { execution: "EXECUTION_REJECTED", reason: attributed.reason, scope };
  }
  return { execution: "EXECUTION_VALIDATED", reason: "LOCAL_EXECUTION_MATCHED", scope };
}

/** The Base Sepolia verifier must not accept a local chain id as funding evidence. */
export function sepoliaVerifierRejectsLocalChain(chainId: number): boolean {
  const result = verifyAtomicPurchaseEvidence({
    expectedChainId: chainId,
    authorizedContract: getAddress("0x0000000000000000000000000000000000000A11"),
    expectedToken: getAddress("0x00000000000000000000000000000000000000C1"),
    expected: {
      orderId: "0x0000000000000000000000000000000000000000000000000000000000000001",
      snapshotHash: "0x0000000000000000000000000000000000000000000000000000000000000001",
      payer: getAddress("0x00000000000000000000000000000000000000B1"),
      token: getAddress("0x00000000000000000000000000000000000000C1"),
      grossAmount: 1n,
      recipientsHash: "0x0000000000000000000000000000000000000000000000000000000000000001",
      policyVersion: 2,
      policyIdHash: "0x0000000000000000000000000000000000000000000000000000000000000001",
      recipients: [],
    },
    receipt: {
      status: "success",
      transactionHash: "0x0000000000000000000000000000000000000000000000000000000000000002",
      blockHash: "0x0000000000000000000000000000000000000000000000000000000000000003",
      blockNumber: 1n,
    },
    logs: [],
    purchaseEventLogIndex: 0,
  });
  return result.reasonCode === "WRONG_CHAIN_ID" && result.verdict === "EVIDENCE_INVALID";
}
