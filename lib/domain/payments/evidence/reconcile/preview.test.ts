import { describe, expect, it } from "vitest";
import { getAddress, keccak256, toBytes } from "viem";
import { MOC_PRODUCT_FEE_POLICY_V1, MOC_PRODUCT_FEE_POLICY_V2 } from "@/lib/domain/economics/policy";
import { buildExpected, buildPurchaseBundle, buildVerifyInput } from "../fixtures";
import { verifyAtomicPurchaseEvidence } from "../verify";
import { buildReconciliationPreview } from "./preview";

const TREASURY = "moc:actor:pay-002d-treasury";
const ARTIST = "moc:actor:pay-002d-artist";

describe("reconciliation preview", () => {
  it("matches snapshot v2 90/10 to attributed credits without writing revenue", () => {
    const artistAccount = getAddress("0x0000000000000000000000000000000000001000");
    const treasuryAccount = getAddress("0x0000000000000000000000000000000000001001");
    const gross = 1_000_000n;
    const expected = buildExpected({
      recipients: [
        { account: artistAccount, amount: 900_000n },
        { account: treasuryAccount, amount: 100_000n },
      ],
      grossAmount: gross,
    });
    const bundle = buildPurchaseBundle({ expected });
    const input = buildVerifyInput({ bundle });
    const verified = verifyAtomicPurchaseEvidence(input);
    expect(verified.verdict).toBe("EVIDENCE_VALID");
    if (!verified.normalizedEvidence) throw new Error("missing evidence");

    const preview = buildReconciliationPreview({
      orderRef: "order-1",
      releaseId: "release-1",
      workId: "work-1",
      grossAmount: gross,
      assetId: "USDC",
      decimals: 6,
      treasuryActorRef: TREASURY,
      treasuryAccount,
      snapshotPolicy: {
        policyId: MOC_PRODUCT_FEE_POLICY_V2.policyId,
        policyVersion: MOC_PRODUCT_FEE_POLICY_V2.version,
        protocolFeeBps: 1000,
        convenienceFeeBps: 0,
      },
      rule: {
        ruleId: "rule-1",
        shares: [{ actorRef: ARTIST, bps: 10_000, source: { kind: "participation", id: "p1" } }],
      },
      recipientAccounts: [artistAccount],
      evidence: verified.normalizedEvidence,
      executionStatus: "EXECUTION_VALID",
      finalityStatus: "FINALITY_PENDING",
      snapshotHash: input.expected.snapshotHash,
      expectedSnapshotHash: input.expected.snapshotHash,
    });

    expect(preview.executableSettlement).toBe(false);
    expect(preview.fundingVerified).toBe(false);
    expect(preview.onChainTransfersAlreadyExecuted).toBe(true);
    expect(preview.mocFee).toBe(100_000n);
    expect(preview.artistPoolTotal).toBe(900_000n);
    expect(preview.status).toBe("MATCHED");
    expect(preview.accountingRecognitionStatus).toBe("PREVIEW_ONLY");
  });

  it("preserves historical 500 bps when requireCurrentSalesPolicy is false", () => {
    const preview = buildReconciliationPreview({
      orderRef: "order-hist",
      releaseId: "release-h",
      workId: "work-h",
      grossAmount: 1_000_000n,
      assetId: "USDC",
      decimals: 6,
      treasuryActorRef: TREASURY,
      requireCurrentSalesPolicy: false,
      snapshotPolicy: {
        policyId: MOC_PRODUCT_FEE_POLICY_V1.policyId,
        policyVersion: MOC_PRODUCT_FEE_POLICY_V1.version,
        protocolFeeBps: 500,
        convenienceFeeBps: 0,
      },
      rule: {
        ruleId: "rule-h",
        shares: [{ actorRef: ARTIST, bps: 10_000, source: { kind: "participation", id: "p1" } }],
      },
      evidence: null,
      finalityStatus: "NONE",
      snapshotHash: keccak256(toBytes("h")),
      expectedSnapshotHash: keccak256(toBytes("h")),
    });
    expect(preview.protocolFeeBps).toBe(500);
    expect(preview.mocFee).toBe(50_000n);
    expect(preview.status).toBe("INCOMPLETE");
  });

  it("flags missing treasury and unmatched transfers", () => {
    const preview = buildReconciliationPreview({
      orderRef: "order-2",
      releaseId: "release-2",
      workId: "work-2",
      grossAmount: 1_000_000n,
      assetId: "USDC",
      decimals: 6,
      treasuryActorRef: "not-an-actor",
      snapshotPolicy: {
        policyId: MOC_PRODUCT_FEE_POLICY_V2.policyId,
        policyVersion: 2,
        protocolFeeBps: 1000,
        convenienceFeeBps: 0,
      },
      rule: {
        ruleId: "rule-2",
        shares: [
          { actorRef: ARTIST, bps: 5_000, source: { kind: "participation", id: "p1" } },
          { actorRef: ARTIST, bps: 5_000, source: { kind: "participation", id: "p2" } },
        ],
      },
      evidence: null,
      finalityStatus: "NONE",
      snapshotHash: keccak256(toBytes("a")),
      expectedSnapshotHash: keccak256(toBytes("b")),
    });
    expect(preview.status).toBe("INCOMPLETE");
    expect(preview.diffs.some((row) => row.code === "TREASURY_ABSENT")).toBe(true);
    expect(preview.diffs.some((row) => row.code === "DUPLICATE_BENEFICIARY")).toBe(true);
  });

  it("blocks recognition for CONFLICTED execution", () => {
    const preview = buildReconciliationPreview({
      orderRef: "order-blocked",
      releaseId: "release-b",
      workId: "work-b",
      grossAmount: 1_000_000n,
      assetId: "USDC",
      decimals: 6,
      treasuryActorRef: TREASURY,
      snapshotPolicy: {
        policyId: MOC_PRODUCT_FEE_POLICY_V2.policyId,
        policyVersion: 2,
        protocolFeeBps: 1000,
        convenienceFeeBps: 0,
      },
      rule: {
        ruleId: "rule-b",
        shares: [{ actorRef: ARTIST, bps: 10_000, source: { kind: "participation", id: "p1" } }],
      },
      evidence: null,
      executionStatus: "CONFLICTED",
      finalityStatus: "FINALITY_CONFLICT",
      snapshotHash: keccak256(toBytes("x")),
      expectedSnapshotHash: keccak256(toBytes("x")),
    });
    expect(preview.status).toBe("BLOCKED");
    expect(preview.accountingRecognitionStatus).toBe("BLOCKED");
    expect(preview.executableSettlement).toBe(false);
  });
});
