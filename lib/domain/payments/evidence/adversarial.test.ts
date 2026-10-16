import { getAddress, keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";
import { logKey, orderKey } from "../atomicPurchase/settlementMatch";
import {
  buildExpected,
  buildPurchaseBundle,
  buildVerifyInput,
  encodeTransferLog,
  FIXTURE_CHAIN_ID,
  FIXTURE_CONTRACT,
  FIXTURE_PAYER,
  FIXTURE_TOKEN,
  FIXTURE_TX,
} from "./fixtures";
import { verifyAtomicPurchaseEvidence } from "./verify";

describe("adversarial purchase evidence", () => {
  it("rejects a missing pull transfer", () => {
    const bundle = buildPurchaseBundle({});
    const withoutPull = bundle.logs.filter((log) => log.logIndex !== 0);
    const result = verifyAtomicPurchaseEvidence(
      buildVerifyInput({ bundle, logs: withoutPull }),
    );
    expect(result).toMatchObject({ verdict: "EVIDENCE_INVALID", reasonCode: "MISSING_PULL" });
  });

  it("rejects a missing credit transfer", () => {
    const bundle = buildPurchaseBundle({});
    const withoutCredit = bundle.logs.filter((log) => log.logIndex !== 1);
    const result = verifyAtomicPurchaseEvidence(
      buildVerifyInput({ bundle, logs: withoutCredit }),
    );
    expect(result).toMatchObject({ verdict: "EVIDENCE_INVALID", reasonCode: "MISSING_CREDIT" });
  });

  it("rejects an unexpected extra transfer that touches the purchase contract", () => {
    const extra = encodeTransferLog({
      token: FIXTURE_TOKEN,
      from: FIXTURE_CONTRACT,
      to: getAddress("0x0000000000000000000000000000000000000EEE"),
      amount: 7n,
      logIndex: 0,
    });
    const bundle = buildPurchaseBundle({ extraTransfers: [extra] });
    const result = verifyAtomicPurchaseEvidence(buildVerifyInput({ bundle }));
    expect(result).toMatchObject({
      verdict: "EVIDENCE_INVALID",
      reasonCode: "UNEXPECTED_TRANSFER",
    });
  });

  it("returns INDETERMINATE when two pull candidates exist in the window", () => {
    const expected = buildExpected();
    const bundle = buildPurchaseBundle({ expected });
    const duplicatePull = encodeTransferLog({
      token: FIXTURE_TOKEN,
      from: FIXTURE_PAYER,
      to: FIXTURE_CONTRACT,
      amount: expected.grossAmount,
      logIndex: 50,
    });
    const logs = [
      ...bundle.logs.slice(0, bundle.purchaseEventLogIndex),
      { ...duplicatePull, logIndex: bundle.purchaseEventLogIndex },
      {
        ...bundle.logs[bundle.purchaseEventLogIndex],
        logIndex: bundle.purchaseEventLogIndex + 1,
      },
    ];
    const result = verifyAtomicPurchaseEvidence(
      buildVerifyInput({
        bundle,
        logs,
        purchaseEventLogIndex: bundle.purchaseEventLogIndex + 1,
      }),
    );
    expect(result).toMatchObject({
      verdict: "EVIDENCE_INDETERMINATE",
      reasonCode: "AMBIGUOUS_TRANSFER",
    });
  });

  it("rejects reused logIndex and duplicate order keys (replay / concurrent)", () => {
    const input = buildVerifyInput();
    const first = verifyAtomicPurchaseEvidence(input);
    expect(first.verdict).toBe("EVIDENCE_VALID");
    if (!first.normalizedEvidence || !first.eventId) throw new Error("missing");

    const usedEvent = new Set<string>([first.eventId]);
    expect(
      verifyAtomicPurchaseEvidence(buildVerifyInput({ usedKeys: usedEvent })),
    ).toMatchObject({ reasonCode: "LOG_INDEX_REUSED" });

    const usedOrder = new Set<string>([
      orderKey(FIXTURE_CHAIN_ID, FIXTURE_CONTRACT, input.expected.orderId),
    ]);
    expect(
      verifyAtomicPurchaseEvidence(buildVerifyInput({ usedKeys: usedOrder })),
    ).toMatchObject({ reasonCode: "DUPLICATE_PURCHASE" });

    const usedTransfer = new Set<string>([
      logKey(FIXTURE_CHAIN_ID, FIXTURE_TX, first.normalizedEvidence.transfers[0].logIndex),
    ]);
    expect(
      verifyAtomicPurchaseEvidence(buildVerifyInput({ usedKeys: usedTransfer })),
    ).toMatchObject({ reasonCode: "MISSING_PULL" });
  });

  it("still verifies when transfer logs arrive out of array order", () => {
    const bundle = buildPurchaseBundle({});
    const shuffled = [...bundle.logs].reverse();
    const result = verifyAtomicPurchaseEvidence(
      buildVerifyInput({ bundle, logs: shuffled }),
    );
    expect(result.verdict).toBe("EVIDENCE_VALID");
  });

  it("rejects a receipt whose transaction hash does not match the logs", () => {
    const input = buildVerifyInput();
    const result = verifyAtomicPurchaseEvidence({
      ...input,
      receipt: {
        ...input.receipt,
        transactionHash: keccak256(toBytes("other-tx")),
      },
    });
    expect(result).toMatchObject({
      verdict: "EVIDENCE_INVALID",
      reasonCode: "RECEIPT_TX_MISMATCH",
    });
  });

  it("returns INDETERMINATE for incomplete log payloads", () => {
    const input = buildVerifyInput();
    const broken = [
      {
        ...input.logs[0],
        topics: undefined as unknown as [ `0x${string}`, ...`0x${string}`[] ],
      },
      ...input.logs.slice(1),
    ];
    const result = verifyAtomicPurchaseEvidence({ ...input, logs: broken });
    expect(result).toMatchObject({
      verdict: "EVIDENCE_INDETERMINATE",
      reasonCode: "INCOMPLETE_EVIDENCE",
    });
  });

  it("rejects malformed top-level input", () => {
    const result = verifyAtomicPurchaseEvidence(
      null as unknown as Parameters<typeof verifyAtomicPurchaseEvidence>[0],
    );
    expect(result).toMatchObject({
      verdict: "EVIDENCE_INVALID",
      reasonCode: "MALFORMED_INPUT",
    });
  });

  it("treats another txHash with the same logIndex as a different identity only when keys differ", () => {
    const otherTx = keccak256(toBytes("other-purchase-tx"));
    const first = buildVerifyInput();
    const firstResult = verifyAtomicPurchaseEvidence(first);
    expect(firstResult.verdict).toBe("EVIDENCE_VALID");

    const secondBundle = buildPurchaseBundle({
      expected: buildExpected({ orderId: keccak256(toBytes("order-other-tx")) }),
    });
    const logs = secondBundle.logs.map((log) => ({
      ...log,
      transactionHash: otherTx,
      blockHash: keccak256(toBytes("other-block")),
    }));
    const second = verifyAtomicPurchaseEvidence(
      buildVerifyInput({
        bundle: secondBundle,
        logs,
        receipt: {
          status: "success",
          transactionHash: otherTx,
          blockHash: keccak256(toBytes("other-block")),
          blockNumber: 2_000_000n,
        },
        usedKeys: new Set([firstResult.eventId!]),
      }),
    );
    expect(second.verdict).toBe("EVIDENCE_VALID");
    expect(second.eventId).not.toBe(firstResult.eventId);
  });
});
