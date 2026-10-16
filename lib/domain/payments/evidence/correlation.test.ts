import { getAddress, keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";
import {
  buildExpected,
  buildPurchaseBundle,
  buildVerifyInput,
  encodePurchaseLog,
  FIXTURE_CONTRACT,
  FIXTURE_TOKEN,
} from "./fixtures";
import { verifyAtomicPurchaseEvidence } from "./verify";

describe("purchase evidence correlation", () => {
  it("rejects a wrong chain id", () => {
    const result = verifyAtomicPurchaseEvidence(buildVerifyInput({ expectedChainId: 8453 }));
    expect(result).toMatchObject({ verdict: "EVIDENCE_INVALID", reasonCode: "WRONG_CHAIN_ID" });
  });

  it("rejects a reverted receipt", () => {
    const input = buildVerifyInput();
    const result = verifyAtomicPurchaseEvidence({
      ...input,
      receipt: { ...input.receipt, status: "reverted" },
    });
    expect(result).toMatchObject({ verdict: "EVIDENCE_INVALID", reasonCode: "RECEIPT_REVERTED" });
  });

  it("rejects a missing purchase event", () => {
    const input = buildVerifyInput();
    const result = verifyAtomicPurchaseEvidence({
      ...input,
      purchaseEventLogIndex: 999,
    });
    expect(result).toMatchObject({ verdict: "EVIDENCE_INVALID", reasonCode: "EVENT_MISSING" });
  });

  it("rejects an event from a false contract", () => {
    const expected = buildExpected();
    const bundle = buildPurchaseBundle({
      expected,
      contract: getAddress("0x0000000000000000000000000000000000000B0B"),
    });
    const result = verifyAtomicPurchaseEvidence(
      buildVerifyInput({
        bundle,
        authorizedContract: FIXTURE_CONTRACT,
      }),
    );
    expect(result).toMatchObject({ verdict: "EVIDENCE_INVALID", reasonCode: "FALSE_CONTRACT" });
  });

  it("rejects mismatched order, snapshot, payer, gross, recipients, and policy fields", () => {
    const bundle = buildPurchaseBundle({});
    const cases: Array<{ expected: ReturnType<typeof buildExpected>; reason: string }> = [
      {
        expected: { ...bundle.expected, orderId: keccak256(toBytes("other-order")) },
        reason: "ORDER_MISMATCH",
      },
      {
        expected: { ...bundle.expected, snapshotHash: keccak256(toBytes("other-snap")) },
        reason: "SNAPSHOT_MISMATCH",
      },
      {
        expected: {
          ...bundle.expected,
          payer: getAddress("0x00000000000000000000000000000000000000B2"),
        },
        reason: "PAYER_MISMATCH",
      },
      {
        expected: { ...bundle.expected, grossAmount: bundle.expected.grossAmount + 1n },
        reason: "GROSS_MISMATCH",
      },
      {
        expected: {
          ...bundle.expected,
          recipientsHash: keccak256(toBytes("other-recipients")),
        },
        reason: "RECIPIENTS_HASH_MISMATCH",
      },
      {
        expected: { ...bundle.expected, policyVersion: 1 },
        reason: "POLICY_MISMATCH",
      },
      {
        expected: {
          ...bundle.expected,
          policyIdHash: keccak256(toBytes("moc-product-fee-v1")),
        },
        reason: "POLICY_MISMATCH",
      },
    ];
    for (const row of cases) {
      const result = verifyAtomicPurchaseEvidence(
        buildVerifyInput({ bundle, expected: row.expected }),
      );
      expect(result.reasonCode).toBe(row.reason);
      expect(result.verdict).toBe("EVIDENCE_INVALID");
    }
  });

  it("rejects a false token on the event", () => {
    const expected = buildExpected({
      token: getAddress("0x0000000000000000000000000000000000000BAD"),
    });
    const bundle = buildPurchaseBundle({ expected });
    const result = verifyAtomicPurchaseEvidence(
      buildVerifyInput({
        bundle,
        expectedToken: FIXTURE_TOKEN,
        expected: { ...expected, token: FIXTURE_TOKEN },
      }),
    );
    expect(result).toMatchObject({ verdict: "EVIDENCE_INVALID", reasonCode: "FALSE_TOKEN" });
  });

  it("rejects a duplicate AtomicPurchaseExecuted for the same orderId", () => {
    const bundle = buildPurchaseBundle({});
    const duplicate = encodePurchaseLog({
      contract: FIXTURE_CONTRACT,
      expected: bundle.expected,
      logIndex: bundle.purchaseEventLogIndex + 1,
    });
    const result = verifyAtomicPurchaseEvidence(
      buildVerifyInput({
        bundle,
        logs: [...bundle.logs, duplicate],
      }),
    );
    expect(result).toMatchObject({ verdict: "EVIDENCE_INVALID", reasonCode: "EVENT_DUPLICATE" });
  });
});
