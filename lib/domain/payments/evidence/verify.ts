import { getAddress, type Address, type Hex } from "viem";
import { hashRecipientLines } from "../atomicPurchase/eip712";
import { logKey, orderKey } from "../atomicPurchase/settlementMatch";
import {
  decodeAuthorizedTransfers,
  listPurchaseEvents,
  tryDecodePurchaseEvent,
  type DecodedTransfer,
} from "./decode";
import {
  AUTHORIZED_CHAIN_ID,
  EVIDENCE_VERIFIER_VERSION,
  type EvidenceReasonCode,
  type NormalizedEvidence,
  type NormalizedTransferEvidence,
  type VerifyAtomicPurchaseEvidenceInput,
  type VerifyAtomicPurchaseEvidenceResult,
} from "./types";

function fail(
  reasonCode: EvidenceReasonCode,
  partial: Partial<VerifyAtomicPurchaseEvidenceResult> = {},
): VerifyAtomicPurchaseEvidenceResult {
  return {
    verdict: reasonCode === "AMBIGUOUS_TRANSFER" || reasonCode === "INCOMPLETE_EVIDENCE"
      ? "EVIDENCE_INDETERMINATE"
      : "EVIDENCE_INVALID",
    reasonCode,
    orderId: partial.orderId ?? null,
    eventId: partial.eventId ?? null,
    transactionHash: partial.transactionHash ?? null,
    blockHash: partial.blockHash ?? null,
    normalizedEvidence: null,
    verifierVersion: EVIDENCE_VERIFIER_VERSION,
  };
}

function indeterminate(
  reasonCode: EvidenceReasonCode,
  partial: Partial<VerifyAtomicPurchaseEvidenceResult> = {},
): VerifyAtomicPurchaseEvidenceResult {
  return {
    verdict: "EVIDENCE_INDETERMINATE",
    reasonCode,
    orderId: partial.orderId ?? null,
    eventId: partial.eventId ?? null,
    transactionHash: partial.transactionHash ?? null,
    blockHash: partial.blockHash ?? null,
    normalizedEvidence: null,
    verifierVersion: EVIDENCE_VERIFIER_VERSION,
  };
}

function same(left: Address | Hex, right: Address | Hex): boolean {
  return left.toLowerCase() === right.toLowerCase();
}

/**
 * Pure offline verifier for atomic purchase evidence.
 * No RPC, no database, no secrets, no revenue writes, no settlement.
 */
export function verifyAtomicPurchaseEvidence(
  input: VerifyAtomicPurchaseEvidenceInput,
): VerifyAtomicPurchaseEvidenceResult {
  if (!input || !input.expected || !input.receipt || !Array.isArray(input.logs)) {
    return fail("MALFORMED_INPUT");
  }

  const usedKeys = input.usedKeys ?? new Set<string>();
  let authorizedContract: Address;
  let expectedToken: Address;
  try {
    authorizedContract = getAddress(input.authorizedContract);
    expectedToken = getAddress(input.expectedToken);
  } catch {
    return fail("MALFORMED_INPUT");
  }

  if (input.expectedChainId !== AUTHORIZED_CHAIN_ID) {
    return fail("WRONG_CHAIN_ID", {
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }

  if (input.receipt.status !== "success") {
    return fail("RECEIPT_REVERTED", {
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
      orderId: input.expected.orderId,
    });
  }

  if (
    typeof input.purchaseEventLogIndex !== "number" ||
    !Number.isInteger(input.purchaseEventLogIndex) ||
    input.purchaseEventLogIndex < 0
  ) {
    return fail("MALFORMED_INPUT", {
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
      orderId: input.expected.orderId,
    });
  }

  for (const log of input.logs) {
    if (
      !log ||
      typeof log.logIndex !== "number" ||
      !log.topics ||
      log.topics.length === 0 ||
      log.data === undefined
    ) {
      return indeterminate("INCOMPLETE_EVIDENCE", {
        transactionHash: input.receipt.transactionHash,
        blockHash: input.receipt.blockHash,
        orderId: input.expected.orderId,
      });
    }
    if (!same(log.transactionHash, input.receipt.transactionHash)) {
      return fail("RECEIPT_TX_MISMATCH", {
        transactionHash: input.receipt.transactionHash,
        blockHash: input.receipt.blockHash,
        orderId: input.expected.orderId,
      });
    }
    if (!same(log.blockHash, input.receipt.blockHash)) {
      return fail("RECEIPT_TX_MISMATCH", {
        transactionHash: input.receipt.transactionHash,
        blockHash: input.receipt.blockHash,
        orderId: input.expected.orderId,
      });
    }
  }

  const eventId = logKey(
    input.expectedChainId,
    input.receipt.transactionHash,
    input.purchaseEventLogIndex,
  );
  const purchaseOrderKey = orderKey(
    input.expectedChainId,
    authorizedContract,
    input.expected.orderId,
  );

  if (usedKeys.has(eventId)) {
    return fail("LOG_INDEX_REUSED", {
      orderId: input.expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }
  if (usedKeys.has(purchaseOrderKey)) {
    return fail("DUPLICATE_PURCHASE", {
      orderId: input.expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }

  const purchaseLog = input.logs.find((log) => log.logIndex === input.purchaseEventLogIndex);
  if (!purchaseLog) {
    return fail("EVENT_MISSING", {
      orderId: input.expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }

  if (!same(purchaseLog.address, authorizedContract)) {
    return fail("FALSE_CONTRACT", {
      orderId: input.expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }

  const decoded = tryDecodePurchaseEvent(purchaseLog);
  if (!decoded) {
    return fail("EVENT_DECODE_FAILED", {
      orderId: input.expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }

  const duplicates = listPurchaseEvents(input.logs, authorizedContract).filter(
    (event) =>
      event.logIndex !== decoded.logIndex && same(event.orderId, input.expected.orderId),
  );
  if (duplicates.length > 0) {
    return fail("EVENT_DUPLICATE", {
      orderId: input.expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }

  const expected = input.expected;
  if (!same(decoded.orderId, expected.orderId)) {
    return fail("ORDER_MISMATCH", {
      orderId: expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }
  if (!same(decoded.snapshotHash, expected.snapshotHash)) {
    return fail("SNAPSHOT_MISMATCH", {
      orderId: expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }
  if (!same(decoded.payer, expected.payer)) {
    return fail("PAYER_MISMATCH", {
      orderId: expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }
  if (!same(decoded.token, expected.token) || !same(decoded.token, expectedToken)) {
    return fail("FALSE_TOKEN", {
      orderId: expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }
  if (decoded.grossAmount !== expected.grossAmount) {
    return fail("GROSS_MISMATCH", {
      orderId: expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }
  if (!same(decoded.recipientsHash, expected.recipientsHash)) {
    return fail("RECIPIENTS_HASH_MISMATCH", {
      orderId: expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }
  if (
    decoded.policyVersion !== expected.policyVersion ||
    !same(decoded.policyIdHash, expected.policyIdHash)
  ) {
    return fail("POLICY_MISMATCH", {
      orderId: expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }

  const listedHash = hashRecipientLines(expected.recipients);
  if (!same(listedHash, expected.recipientsHash)) {
    return fail("RECIPIENTS_HASH_MISMATCH", {
      orderId: expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }

  const purchaseEvents = listPurchaseEvents(input.logs, authorizedContract);
  const previous = [...purchaseEvents]
    .reverse()
    .find((event) => event.logIndex < decoded.logIndex);
  const windowStart = previous ? previous.logIndex + 1 : 0;
  const windowEnd = decoded.logIndex - 1;

  const allTokenTransfers = decodeAuthorizedTransfers(input.logs, expectedToken);
  const windowTransfers = allTokenTransfers.filter(
    (transfer) => transfer.logIndex >= windowStart && transfer.logIndex <= windowEnd,
  );

  if (windowTransfers.length === 0 && expected.recipients.length > 0) {
    return fail("WINDOW_EMPTY", {
      orderId: expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }

  const attribution = attributeInWindow({
    chainId: input.expectedChainId,
    transactionHash: input.receipt.transactionHash,
    purchaseContract: authorizedContract,
    purchaseLogIndex: decoded.logIndex,
    payer: getAddress(expected.payer),
    token: expectedToken,
    grossAmount: expected.grossAmount,
    recipients: expected.recipients,
    windowTransfers,
    usedKeys,
  });

  if (!attribution.ok) {
    if (attribution.reason === "AMBIGUOUS_TRANSFER") {
      return indeterminate("AMBIGUOUS_TRANSFER", {
        orderId: expected.orderId,
        eventId,
        transactionHash: input.receipt.transactionHash,
        blockHash: input.receipt.blockHash,
      });
    }
    return fail(attribution.reason, {
      orderId: expected.orderId,
      eventId,
      transactionHash: input.receipt.transactionHash,
      blockHash: input.receipt.blockHash,
    });
  }

  const normalized: NormalizedEvidence = {
    chainId: input.expectedChainId,
    transactionHash: input.receipt.transactionHash,
    blockHash: input.receipt.blockHash,
    blockNumber: input.receipt.blockNumber,
    purchaseContract: authorizedContract,
    purchaseLogIndex: decoded.logIndex,
    orderId: expected.orderId,
    snapshotHash: expected.snapshotHash,
    payer: getAddress(expected.payer),
    token: expectedToken,
    grossAmount: expected.grossAmount,
    recipientsHash: expected.recipientsHash,
    policyVersion: expected.policyVersion,
    policyIdHash: expected.policyIdHash,
    transfers: attribution.transfers,
    eventId,
  };

  return {
    verdict: "EVIDENCE_VALID",
    reasonCode: "OK",
    orderId: expected.orderId,
    eventId,
    transactionHash: input.receipt.transactionHash,
    blockHash: input.receipt.blockHash,
    normalizedEvidence: normalized,
    verifierVersion: EVIDENCE_VERIFIER_VERSION,
  };
}

type WindowAttribution =
  | { ok: true; transfers: NormalizedTransferEvidence[] }
  | { ok: false; reason: EvidenceReasonCode };

function attributeInWindow(input: {
  chainId: number;
  transactionHash: Hex;
  purchaseContract: Address;
  purchaseLogIndex: number;
  payer: Address;
  token: Address;
  grossAmount: bigint;
  recipients: VerifyAtomicPurchaseEvidenceInput["expected"]["recipients"];
  windowTransfers: readonly DecodedTransfer[];
  usedKeys: ReadonlySet<string>;
}): WindowAttribution {
  const { purchaseContract, payer, token, grossAmount, recipients, windowTransfers, usedKeys } =
    input;

  if (recipients.length === 0) return { ok: false, reason: "INCOMPLETE_EVIDENCE" };
  if (recipients.length > 16) return { ok: false, reason: "ATTRIBUTION_FAILED" };

  let sum = 0n;
  let previous = 0n;
  for (let i = 0; i < recipients.length; i++) {
    const account = getAddress(recipients[i].account);
    const amount = recipients[i].amount;
    if (account === "0x0000000000000000000000000000000000000000") {
      return { ok: false, reason: "ATTRIBUTION_FAILED" };
    }
    if (same(account, purchaseContract)) return { ok: false, reason: "ATTRIBUTION_FAILED" };
    if (amount <= 0n) return { ok: false, reason: "ATTRIBUTION_FAILED" };
    const asInt = BigInt(account);
    if (i > 0 && asInt <= previous) return { ok: false, reason: "ATTRIBUTION_FAILED" };
    previous = asInt;
    sum += amount;
  }
  if (sum !== grossAmount) return { ok: false, reason: "GROSS_MISMATCH" };

  const available = windowTransfers.filter((transfer) => {
    const key = logKey(input.chainId, input.transactionHash, transfer.logIndex);
    return (
      !usedKeys.has(key) &&
      transfer.logIndex !== input.purchaseLogIndex &&
      same(transfer.token, token)
    );
  });

  const pullCandidates = available.filter(
    (transfer) =>
      same(transfer.from, payer) &&
      same(transfer.to, purchaseContract) &&
      transfer.amount === grossAmount,
  );
  if (pullCandidates.length === 0) return { ok: false, reason: "MISSING_PULL" };
  if (pullCandidates.length > 1) return { ok: false, reason: "AMBIGUOUS_TRANSFER" };
  const pull = pullCandidates[0];
  const consumed = new Set<number>([pull.logIndex]);

  const normalized: NormalizedTransferEvidence[] = [
    {
      logIndex: pull.logIndex,
      from: pull.from,
      to: pull.to,
      amount: pull.amount,
      role: "pull",
    },
  ];

  for (const line of recipients) {
    const account = getAddress(line.account);
    const creditCandidates = available.filter(
      (transfer) =>
        !consumed.has(transfer.logIndex) &&
        same(transfer.from, purchaseContract) &&
        same(transfer.to, account) &&
        transfer.amount === line.amount,
    );
    if (creditCandidates.length === 0) return { ok: false, reason: "MISSING_CREDIT" };
    if (creditCandidates.length > 1) return { ok: false, reason: "AMBIGUOUS_TRANSFER" };
    const credit = creditCandidates[0];
    consumed.add(credit.logIndex);
    normalized.push({
      logIndex: credit.logIndex,
      from: credit.from,
      to: credit.to,
      amount: credit.amount,
      role: "credit",
    });
  }

  for (const transfer of available) {
    if (consumed.has(transfer.logIndex)) continue;
    const touchesContract =
      same(transfer.from, purchaseContract) || same(transfer.to, purchaseContract);
    if (touchesContract) {
      return { ok: false, reason: "UNEXPECTED_TRANSFER" };
    }
  }

  for (const transfer of normalized) {
    const key = logKey(input.chainId, input.transactionHash, transfer.logIndex);
    if (usedKeys.has(key)) return { ok: false, reason: "LOG_INDEX_REUSED" };
  }

  return { ok: true, transfers: normalized };
}
