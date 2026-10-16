import { recordRevenue } from "@/lib/domain/economics/engine";
import { money } from "@/lib/domain/economics/money";
import {
  MOC_PRODUCT_FEE_POLICY_V1,
  MOC_PRODUCT_FEE_POLICY_V2,
  type ProtocolFeePolicy,
} from "@/lib/domain/economics/policy";
import type { DistributionRule } from "@/lib/domain/economics/types";
import type { Address, Hex } from "viem";
import type { NormalizedEvidence, NormalizedTransferEvidence } from "../types";
import type { AccountingRecognitionStatus } from "../persistence/stateMachine";
import type { PersistedEvidenceStatus } from "../persistence/types";

export type ReconciliationLine = {
  actorRef: string;
  account: Address | null;
  amount: bigint;
  shareBps: number;
  sourceKind: string;
  transferLogIndex: number | null;
  transferMatched: boolean;
};

export type ReconciliationDiff =
  | { code: "GROSS_MISMATCH"; detail: string }
  | { code: "FEE_MISMATCH"; detail: string }
  | { code: "LINE_MISSING_TRANSFER"; detail: string }
  | { code: "TRANSFER_UNMATCHED"; detail: string }
  | { code: "POLICY_DRIFT"; detail: string }
  | { code: "TREASURY_ABSENT"; detail: string }
  | { code: "DUPLICATE_BENEFICIARY"; detail: string }
  | { code: "SUM_MISMATCH"; detail: string }
  | { code: "RECOGNITION_BLOCKED"; detail: string };

export type ReconciliationPreviewStatus = "MATCHED" | "MISMATCH" | "INCOMPLETE" | "BLOCKED";

export type ReconciliationPreview = {
  orderRef: string;
  snapshotHash: Hex;
  status: ReconciliationPreviewStatus;
  grossAmount: bigint;
  artistPoolTotal: bigint;
  mocFee: bigint;
  lines: ReconciliationLine[];
  transfers: NormalizedTransferEvidence[];
  diffs: ReconciliationDiff[];
  executionStatus: PersistedEvidenceStatus | "UNKNOWN";
  finalityStatus: string;
  accountingRecognitionStatus: AccountingRecognitionStatus;
  /** Preview only. Not an executable settlement order. */
  executableSettlement: false;
  /** Preview only. Not EconomicRevenue.fundingStatus = verified. */
  fundingVerified: false;
  /** True when the atomic contract already paid recipients on-chain. */
  onChainTransfersAlreadyExecuted: true;
  policyId: string;
  policyVersion: number;
  protocolFeeBps: number;
  risks: string[];
};

export type SnapshotPolicyInput = {
  policyId: string;
  policyVersion: number;
  protocolFeeBps: number;
  convenienceFeeBps: number;
};

export type ReconciliationPreviewInput = {
  orderRef: string;
  releaseId: string;
  workId: string;
  grossAmount: bigint;
  assetId: string;
  decimals: number;
  treasuryActorRef: string;
  rule: DistributionRule;
  /** Policy from the authorized economic snapshot — not necessarily currentSalesFeePolicy(). */
  snapshotPolicy: SnapshotPolicyInput;
  /** When true, new eligible sales must use v2 / 1000 bps. */
  requireCurrentSalesPolicy?: boolean;
  recipientAccounts?: readonly Address[];
  treasuryAccount?: Address;
  evidence: NormalizedEvidence | null;
  executionStatus?: PersistedEvidenceStatus;
  finalityStatus: string;
  snapshotHash: Hex;
  expectedSnapshotHash: Hex;
};

function resolvePolicy(snapshot: SnapshotPolicyInput): ProtocolFeePolicy {
  if (
    snapshot.policyId === MOC_PRODUCT_FEE_POLICY_V2.policyId &&
    snapshot.policyVersion === MOC_PRODUCT_FEE_POLICY_V2.version
  ) {
    return {
      ...MOC_PRODUCT_FEE_POLICY_V2,
      protocolFeeBps: snapshot.protocolFeeBps,
      convenienceFeeBps: snapshot.convenienceFeeBps,
    };
  }
  if (
    snapshot.policyId === MOC_PRODUCT_FEE_POLICY_V1.policyId &&
    snapshot.policyVersion === MOC_PRODUCT_FEE_POLICY_V1.version
  ) {
    return {
      ...MOC_PRODUCT_FEE_POLICY_V1,
      protocolFeeBps: snapshot.protocolFeeBps,
      convenienceFeeBps: snapshot.convenienceFeeBps,
    };
  }
  return {
    policyId: snapshot.policyId,
    version: snapshot.policyVersion,
    protocolFeeBps: snapshot.protocolFeeBps,
    convenienceFeeBps: snapshot.convenienceFeeBps,
  };
}

/**
 * Deterministic reconciliation preview.
 * MOCAtomicPurchase already transferred USDC; this view must not invent a second payout
 * or write EconomicRevenue. Policy comes from the authorized snapshot.
 */
export function buildReconciliationPreview(
  input: ReconciliationPreviewInput,
): ReconciliationPreview {
  const diffs: ReconciliationDiff[] = [];
  const risks: string[] = [];
  const policy = resolvePolicy(input.snapshotPolicy);
  const executionStatus = input.executionStatus ?? (input.evidence ? "EXECUTION_VALID" : "OBSERVED");

  if (input.requireCurrentSalesPolicy !== false) {
    if (
      policy.policyId !== MOC_PRODUCT_FEE_POLICY_V2.policyId ||
      policy.protocolFeeBps !== 1000
    ) {
      diffs.push({
        code: "POLICY_DRIFT",
        detail: "eligible new sales require snapshot policy v2 / 1000 bps",
      });
    }
  } else if (policy.protocolFeeBps !== input.snapshotPolicy.protocolFeeBps) {
    diffs.push({ code: "POLICY_DRIFT", detail: "snapshot fee bps inconsistent" });
  }

  if (!input.treasuryActorRef.startsWith("moc:actor:")) {
    diffs.push({ code: "TREASURY_ABSENT", detail: "treasury ActorRef missing or invalid" });
  }

  const actorRefs = input.rule.shares.map((row) => row.actorRef);
  if (new Set(actorRefs).size !== actorRefs.length) {
    diffs.push({ code: "DUPLICATE_BENEFICIARY", detail: "distribution rule has duplicate ActorRef" });
  }

  if (input.snapshotHash.toLowerCase() !== input.expectedSnapshotHash.toLowerCase()) {
    diffs.push({ code: "GROSS_MISMATCH", detail: "snapshot hash does not match expected" });
  }

  const accountingRecognitionStatus: AccountingRecognitionStatus =
    executionStatus === "INVALID" ||
    executionStatus === "CONFLICTED" ||
    executionStatus === "REORG_DETECTED" ||
    input.finalityStatus === "FINALITY_CONFLICT"
      ? "BLOCKED"
      : "PREVIEW_ONLY";

  if (accountingRecognitionStatus === "BLOCKED") {
    diffs.push({
      code: "RECOGNITION_BLOCKED",
      detail: "execution/finality plane blocks accounting recognition",
    });
  }

  risks.push("on-chain transfers already executed by MOCAtomicPurchase");
  risks.push("preview must not open SettlementIntent or write EconomicRevenue");
  risks.push("executableSettlement remains false to prevent a second settlement");

  let assessed;
  try {
    assessed = recordRevenue({
      revenueId: `recon-preview:${input.releaseId}:${input.snapshotHash}`,
      distributionId: `recon-dist:${input.releaseId}:${input.snapshotHash}`,
      gross: money(input.grossAmount, input.assetId, input.decimals),
      policy,
      protocolBeneficiary: input.treasuryActorRef,
      funding: "declared",
      rule: input.rule,
      releaseId: input.releaseId,
      workId: input.workId,
      occurredAt: "1970-01-01T00:00:00.000Z",
    });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    return {
      orderRef: input.orderRef,
      snapshotHash: input.snapshotHash,
      status: "INCOMPLETE",
      grossAmount: input.grossAmount,
      artistPoolTotal: 0n,
      mocFee: 0n,
      lines: [],
      transfers: input.evidence?.transfers ?? [],
      diffs: [...diffs, { code: "SUM_MISMATCH", detail }],
      executionStatus,
      finalityStatus: input.finalityStatus,
      accountingRecognitionStatus,
      executableSettlement: false,
      fundingVerified: false,
      onChainTransfersAlreadyExecuted: true,
      policyId: policy.policyId,
      policyVersion: policy.version,
      protocolFeeBps: policy.protocolFeeBps,
      risks,
    };
  }

  const mocFee =
    assessed.entitlements.find((row) => row.source.kind === "protocol")?.amount.units ?? 0n;
  const creative = assessed.entitlements.filter((row) => row.source.kind !== "protocol");
  const artistPoolTotal = creative.reduce((sum, row) => sum + row.amount.units, 0n);

  if (mocFee + artistPoolTotal !== input.grossAmount) {
    diffs.push({
      code: "SUM_MISMATCH",
      detail: `fee ${mocFee} + artists ${artistPoolTotal} != gross ${input.grossAmount}`,
    });
  }

  const expectedFee =
    (input.grossAmount * BigInt(policy.protocolFeeBps)) / 10_000n;
  if (mocFee !== expectedFee) {
    diffs.push({
      code: "FEE_MISMATCH",
      detail: `kernel fee ${mocFee} != snapshot bps expectation ${expectedFee}`,
    });
  }

  const creditTransfers =
    input.evidence?.transfers.filter((row) => row.role === "credit") ?? [];
  const pull = input.evidence?.transfers.find((row) => row.role === "pull");
  if (pull && pull.amount !== input.grossAmount) {
    diffs.push({
      code: "GROSS_MISMATCH",
      detail: `pull ${pull.amount} != gross ${input.grossAmount}`,
    });
  }
  const creditSum = creditTransfers.reduce((sum, row) => sum + row.amount, 0n);
  if (input.evidence && creditSum !== input.grossAmount) {
    diffs.push({
      code: "SUM_MISMATCH",
      detail: `credited ${creditSum} != gross ${input.grossAmount}`,
    });
  }

  const lines: ReconciliationLine[] = creative.map((row, index) => {
    const account = input.recipientAccounts?.[index] ?? null;
    const transfer = account
      ? creditTransfers.find(
          (item) =>
            item.to.toLowerCase() === account.toLowerCase() && item.amount === row.amount.units,
        )
      : undefined;
    if (account && !transfer) {
      diffs.push({
        code: "LINE_MISSING_TRANSFER",
        detail: `${row.actorRef} @ ${account} amount ${row.amount.units}`,
      });
    }
    return {
      actorRef: row.actorRef,
      account,
      amount: row.amount.units,
      shareBps: row.shareBps,
      sourceKind: row.source.kind,
      transferLogIndex: transfer?.logIndex ?? null,
      transferMatched: Boolean(transfer),
    };
  });

  const protocol = assessed.entitlements.find((row) => row.source.kind === "protocol");
  if (protocol) {
    const treasuryAccount = input.treasuryAccount ?? null;
    const transfer = treasuryAccount
      ? creditTransfers.find(
          (item) =>
            item.to.toLowerCase() === treasuryAccount.toLowerCase() &&
            item.amount === protocol.amount.units,
        )
      : undefined;
    if (treasuryAccount && !transfer) {
      diffs.push({
        code: "LINE_MISSING_TRANSFER",
        detail: `protocol @ ${treasuryAccount} amount ${protocol.amount.units}`,
      });
    }
    lines.push({
      actorRef: protocol.actorRef,
      account: treasuryAccount,
      amount: protocol.amount.units,
      shareBps: protocol.shareBps,
      sourceKind: "protocol",
      transferLogIndex: transfer?.logIndex ?? null,
      transferMatched: Boolean(transfer),
    });
  }

  for (const transfer of creditTransfers) {
    const matched = lines.some(
      (line) =>
        line.account &&
        line.account.toLowerCase() === transfer.to.toLowerCase() &&
        line.amount === transfer.amount,
    );
    if (!matched) {
      diffs.push({
        code: "TRANSFER_UNMATCHED",
        detail: `credit log ${transfer.logIndex} to ${transfer.to}`,
      });
    }
  }

  if (input.evidence && input.evidence.grossAmount !== input.grossAmount) {
    diffs.push({
      code: "GROSS_MISMATCH",
      detail: `evidence gross ${input.evidence.grossAmount} != order gross ${input.grossAmount}`,
    });
  }

  if (!input.evidence) {
    diffs.push({ code: "LINE_MISSING_TRANSFER", detail: "execution evidence absent" });
  }

  const status: ReconciliationPreviewStatus =
    accountingRecognitionStatus === "BLOCKED" &&
    (executionStatus === "INVALID" ||
      executionStatus === "CONFLICTED" ||
      executionStatus === "REORG_DETECTED")
      ? "BLOCKED"
      : diffs.filter((row) => row.code !== "RECOGNITION_BLOCKED").length === 0
        ? "MATCHED"
        : input.evidence
          ? "MISMATCH"
          : "INCOMPLETE";

  return {
    orderRef: input.orderRef,
    snapshotHash: input.snapshotHash,
    status,
    grossAmount: input.grossAmount,
    artistPoolTotal,
    mocFee,
    lines,
    transfers: input.evidence?.transfers ?? [],
    diffs,
    executionStatus,
    finalityStatus: input.finalityStatus,
    accountingRecognitionStatus,
    executableSettlement: false,
    fundingVerified: false,
    onChainTransfersAlreadyExecuted: true,
    policyId: policy.policyId,
    policyVersion: policy.version,
    protocolFeeBps: policy.protocolFeeBps,
    risks,
  };
}
