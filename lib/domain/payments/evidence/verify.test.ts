import { getAddress, keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";
import { logKey, orderKey } from "../atomicPurchase/settlementMatch";
import { EVIDENCE_VERIFIER_VERSION } from "./types";
import {
  buildExpected,
  buildPurchaseBundle,
  buildVerifyInput,
  encodeTransferLog,
  FIXTURE_CHAIN_ID,
  FIXTURE_CONTRACT,
  FIXTURE_TOKEN,
  FIXTURE_TX,
} from "./fixtures";
import { verifyAtomicPurchaseEvidence } from "./verify";

describe("verifyAtomicPurchaseEvidence", () => {
  it("accepts a canonical synthetic purchase with exact transfer attribution", () => {
    const input = buildVerifyInput();
    const result = verifyAtomicPurchaseEvidence(input);
    expect(result.verdict).toBe("EVIDENCE_VALID");
    expect(result.reasonCode).toBe("OK");
    expect(result.verifierVersion).toBe(EVIDENCE_VERIFIER_VERSION);
    expect(result.normalizedEvidence?.transfers).toHaveLength(1 + input.expected.recipients.length);
    expect(result.normalizedEvidence?.transfers[0].role).toBe("pull");
    expect(result.eventId).toBe(
      logKey(FIXTURE_CHAIN_ID, FIXTURE_TX, input.purchaseEventLogIndex),
    );
    expect(result).not.toHaveProperty("funding");
    expect(result).not.toHaveProperty("settlement");
  });

  it("ignores unrelated token noise outside the purchase contract path", () => {
    const other = getAddress("0x00000000000000000000000000000000000000D1");
    const noise = encodeTransferLog({
      token: FIXTURE_TOKEN,
      from: other,
      to: getAddress("0x00000000000000000000000000000000000000D2"),
      amount: 1n,
      logIndex: 99,
    });
    const bundle = buildPurchaseBundle({ noiseAfter: [noise] });
    const result = verifyAtomicPurchaseEvidence(buildVerifyInput({ bundle }));
    expect(result.verdict).toBe("EVIDENCE_VALID");
  });

  it("attributes two purchases in one transaction using separate windows", () => {
    const first = buildPurchaseBundle({
      expected: buildExpected({ orderId: keccak256(toBytes("order-a")) }),
      startLogIndex: 0,
    });
    const secondExpected = buildExpected({ orderId: keccak256(toBytes("order-b")) });
    const second = buildPurchaseBundle({
      expected: secondExpected,
      startLogIndex: first.purchaseEventLogIndex + 1,
    });
    const logs = [...first.logs, ...second.logs];
    const receipt = first.receipt;

    const firstResult = verifyAtomicPurchaseEvidence(
      buildVerifyInput({
        bundle: first,
        logs,
        receipt,
      }),
    );
    expect(firstResult.verdict).toBe("EVIDENCE_VALID");
    if (!firstResult.normalizedEvidence) throw new Error("missing evidence");

    const used = new Set<string>([
      firstResult.eventId!,
      orderKey(FIXTURE_CHAIN_ID, FIXTURE_CONTRACT, first.expected.orderId),
      ...firstResult.normalizedEvidence.transfers.map((row) =>
        logKey(FIXTURE_CHAIN_ID, FIXTURE_TX, row.logIndex),
      ),
    ]);

    const secondResult = verifyAtomicPurchaseEvidence(
      buildVerifyInput({
        expected: secondExpected,
        logs,
        receipt,
        purchaseEventLogIndex: second.purchaseEventLogIndex,
        usedKeys: used,
      }),
    );
    expect(secondResult.verdict).toBe("EVIDENCE_VALID");
    expect(secondResult.orderId).toBe(secondExpected.orderId);
  });
});
