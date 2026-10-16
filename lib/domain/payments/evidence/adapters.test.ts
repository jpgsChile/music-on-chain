import { keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";
import {
  asFinalityEvidence,
  atomicPurchaseViewFromEvidence,
  expectedPurchaseFromDomain,
  paymentEvidenceFromVerification,
  transferViewsFromEvidence,
} from "./adapters";
import { buildExpected, buildVerifyInput, FIXTURE_BLOCK, FIXTURE_BLOCK_NUMBER } from "./fixtures";
import { verifyAtomicPurchaseEvidence } from "./verify";

describe("evidence domain adapters", () => {
  it("builds expected purchase from order and immutable snapshot", () => {
    const expected = buildExpected();
    const mapped = expectedPurchaseFromDomain({
      order: {
        orderId: expected.orderId,
        payer: expected.payer,
        token: expected.token,
        grossAmount: expected.grossAmount,
        expiresAt: 1_700_000_000n,
        policyVersion: expected.policyVersion,
        policyIdHash: expected.policyIdHash,
        recipients: expected.recipients,
        status: "OPEN",
      },
      snapshot: {
        snapshotHash: expected.snapshotHash,
        policyVersion: expected.policyVersion,
        policyIdHash: expected.policyIdHash,
        grossAmount: expected.grossAmount,
        recipientsHash: expected.recipientsHash,
      },
    });
    expect(mapped).toMatchObject({
      orderId: expected.orderId,
      snapshotHash: expected.snapshotHash,
      grossAmount: expected.grossAmount,
    });
  });

  it("rejects a snapshot that does not match the order", () => {
    const expected = buildExpected();
    const mapped = expectedPurchaseFromDomain({
      order: {
        orderId: expected.orderId,
        payer: expected.payer,
        token: expected.token,
        grossAmount: expected.grossAmount,
        expiresAt: 1_700_000_000n,
        policyVersion: expected.policyVersion,
        policyIdHash: expected.policyIdHash,
        recipients: expected.recipients,
        status: "OPEN",
      },
      snapshot: {
        snapshotHash: expected.snapshotHash,
        policyVersion: expected.policyVersion,
        policyIdHash: expected.policyIdHash,
        grossAmount: expected.grossAmount + 1n,
        recipientsHash: expected.recipientsHash,
      },
    });
    expect(mapped).toEqual({ error: "SNAPSHOT_ORDER_MISMATCH" });
  });

  it("maps a valid verification to EVIDENCE_OBSERVED without funding or settlement", () => {
    const result = verifyAtomicPurchaseEvidence(buildVerifyInput());
    const evidence = paymentEvidenceFromVerification(result);
    expect(evidence?.state).toBe("EVIDENCE_OBSERVED");
    expect(evidence).not.toHaveProperty("funding");
    expect(evidence).not.toHaveProperty("fundingStatus");
    if (!result.normalizedEvidence) throw new Error("missing");
    expect(atomicPurchaseViewFromEvidence(result.normalizedEvidence).orderId).toBe(
      result.orderId,
    );
    expect(transferViewsFromEvidence(result.normalizedEvidence).length).toBeGreaterThan(0);
  });

  it("keeps finality as a separate typed boundary", () => {
    const finality = asFinalityEvidence({
      observedBlockNumber: FIXTURE_BLOCK_NUMBER,
      observedBlockHash: FIXTURE_BLOCK,
      finalizedChain: [{ blockNumber: FIXTURE_BLOCK_NUMBER, blockHash: FIXTURE_BLOCK }],
      sourceA: { blockNumber: FIXTURE_BLOCK_NUMBER, blockHash: FIXTURE_BLOCK },
      sourceB: { blockNumber: FIXTURE_BLOCK_NUMBER, blockHash: FIXTURE_BLOCK },
    });
    expect(finality.observedBlockHash).toBe(FIXTURE_BLOCK);
    expect(keccak256(toBytes("x")).startsWith("0x")).toBe(true);
  });
});
