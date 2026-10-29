import { getAddress, keccak256, toBytes, type Address, type Hex } from "viem";
import { LOCAL_EXECUTOR_KEY } from "@/lib/domain/economics/execution/base/localChain";
import { buildReconciliationPreview } from "@/lib/domain/payments/evidence/reconcile/preview";
import type { NormalizedTransferEvidence, SyntheticLog } from "@/lib/domain/payments/evidence/types";
import { buildPurchaseAuthorization, signWithEphemeralTestSigner } from "./authorization";
import { decideContentGrant, libraryEntry, type ContentGrant } from "./contentAccess";
import { evaluateSimulatedFinality, type SimulatedHeader } from "./finality";
import { startLocalAtomicChain, type LocalAtomicChain } from "./localChain";
import { verifyLocalAtomicExecution } from "./localVerify";
import { buildPilotOrder, type PilotOrder, type ServerReleaseQuote } from "./order";
import { evaluatePilotRecognition, type PilotRecognition } from "./recognition";

export { startLocalAtomicChain, type LocalAtomicChain };

export type LocalPurchaseOutcome = {
  scope: "LOCAL_EVM_VERIFIED";
  baseSepoliaVerified: false;
  order: PilotOrder;
  transactionHash: Hex;
  recognition: PilotRecognition;
  grant: ContentGrant;
  libraryVisible: boolean;
  creativeBalance: bigint;
  treasuryBalance: bigint;
  reconciliationStatus: string;
};

export async function runLocalPilotPurchase(input: {
  chain: LocalAtomicChain;
  quote: Omit<ServerReleaseQuote, "chainId" | "token"> & { chainId?: number; token?: string };
  buyerActorRef: string;
  idempotencyKey: string;
  payer?: Address;
  nowSeconds?: bigint;
}): Promise<LocalPurchaseOutcome> {
  const payer = input.payer ?? input.chain.payer;
  const quote: ServerReleaseQuote = {
    ...input.quote,
    chainId: input.chain.chainId,
    token: input.chain.usdc,
  };
  const order = buildPilotOrder({
    quote,
    buyerActorRef: input.buyerActorRef,
    idempotencyKey: input.idempotencyKey,
    nowSeconds: input.nowSeconds ?? 1_700_000_000n,
    payer,
  });
  if (order.status !== "OPEN") throw new Error("ORDER_NOT_OPEN");
  const session = assessConnected(payer, input.chain.chainId, quote.chainId);
  if (!session.proceed) throw new Error(session.reason);
  const authorization = buildPurchaseAuthorization(order, payer);
  const signed = await signWithEphemeralTestSigner({
    signerKind: "ephemeral-test",
    privateKey: input.chain.signerKey,
    chainId: input.chain.chainId,
    verifyingContract: input.chain.purchase,
    authorization,
  });
  if (signed.signer.toLowerCase() !== input.chain.signer.toLowerCase()) {
    throw new Error("SIGNER_MISMATCH");
  }
  await input.chain.mint(payer, order.gross);
  await input.chain.approve(LOCAL_EXECUTOR_KEY, input.chain.purchase, order.gross);
  const receipt = await input.chain.purchaseWith({
    ownerKey: LOCAL_EXECUTOR_KEY,
    authorization,
    recipients: order.lines,
    v: signed.v,
    r: signed.r,
    s: signed.s,
  });
  if (receipt.status !== "success") throw new Error("RECEIPT_REVERTED");
  const logs = receipt.logs.map((log) => ({
    address: getAddress(log.address),
    topics: log.topics as [Hex, ...Hex[]],
    data: log.data,
    logIndex: log.logIndex ?? 0,
    transactionHash: receipt.transactionHash,
    blockHash: receipt.blockHash,
    blockNumber: receipt.blockNumber,
  })) satisfies SyntheticLog[];
  const execution = verifyLocalAtomicExecution({
    chainId: input.chain.chainId,
    receiptStatus: receipt.status,
    transactionHash: receipt.transactionHash,
    blockHash: receipt.blockHash,
    blockNumber: receipt.blockNumber,
    purchaseContract: input.chain.purchase,
    expected: {
      orderId: order.orderId,
      snapshotHash: order.snapshotHash,
      payer,
      token: getAddress(quote.token),
      grossAmount: order.gross,
      recipientsHash: order.recipientsHash,
      policyVersion: quote.policy.version,
      policyIdHash: order.policyIdHash,
      recipients: order.lines,
    },
    logs,
  });
  const observed = receipt.blockHash;
  const tip = keccak256(toBytes(`${receipt.blockHash}:tip`));
  const headers: SimulatedHeader[] = [
    { number: receipt.blockNumber, hash: observed, parentHash: keccak256(toBytes("genesis")) },
    { number: receipt.blockNumber + 1n, hash: tip, parentHash: observed },
  ];
  const finality = evaluateSimulatedFinality({
    chainId: input.chain.chainId,
    observedHash: observed,
    sourceA: { operatorId: "local-a", chainId: input.chain.chainId, headers, finalizedHash: tip },
    sourceB: { operatorId: "local-b", chainId: input.chain.chainId, headers, finalizedHash: tip },
  });
  const creativeAccounts = order.lineActors.filter((row) => row.role === "creative").map((row) => row.account);
  const treasury = order.lineActors.find((row) => row.role === "protocol");
  const preview = buildReconciliationPreview({
    orderRef: order.orderRef,
    releaseId: quote.releaseId,
    workId: quote.workId,
    grossAmount: order.gross,
    assetId: "USDC",
    decimals: 6,
    treasuryActorRef: quote.treasuryActorRef,
    rule: {
      ruleId: `pilot-rule:${quote.releaseId}`,
      shares: quote.participants.map((row) => ({
        actorRef: row.actorRef,
        bps: row.poolBps,
        source: { kind: "participation" },
      })),
    },
    snapshotPolicy: {
      policyId: quote.policy.policyId,
      policyVersion: quote.policy.version,
      protocolFeeBps: quote.policy.protocolFeeBps,
      convenienceFeeBps: quote.policy.convenienceFeeBps,
    },
    requireCurrentSalesPolicy: quote.policyScope === "current-sales",
    recipientAccounts: creativeAccounts,
    treasuryAccount: treasury?.account,
    evidence: {
      chainId: input.chain.chainId,
      transactionHash: receipt.transactionHash,
      blockHash: receipt.blockHash,
      blockNumber: receipt.blockNumber,
      purchaseContract: input.chain.purchase,
      purchaseLogIndex: logs.find((log) => log.topics[0])?.logIndex ?? 0,
      orderId: order.orderId,
      snapshotHash: order.snapshotHash,
      payer,
      token: getAddress(quote.token),
      grossAmount: order.gross,
      recipientsHash: order.recipientsHash,
      policyVersion: quote.policy.version,
      policyIdHash: order.policyIdHash,
      transfers: [
        {
          logIndex: 0,
          from: payer,
          to: input.chain.purchase,
          amount: order.gross,
          role: "pull",
        },
        ...order.lines.map((line, index) => ({
          logIndex: index + 1,
          from: input.chain.purchase,
          to: line.account,
          amount: line.amount,
          role: "credit" as const,
        })),
      ] satisfies NormalizedTransferEvidence[],
      eventId: `${input.chain.chainId}:${receipt.transactionHash}`,
    },
    executionStatus: execution.execution === "EXECUTION_VALIDATED" ? "EXECUTION_VALID" : "INVALID",
    finalityStatus: finality.status,
    snapshotHash: order.snapshotHash,
    expectedSnapshotHash: order.snapshotHash,
  });
  const economics = preview.status === "MATCHED" ? "ECONOMIC_MATCHED" : "ECONOMIC_MISMATCH";
  const recognition = evaluatePilotRecognition({
    execution: execution.execution,
    finality: finality.status === "FINALITY_CONFIRMED" ? "FINALITY_CONFIRMED" : "FINALITY_PENDING",
    economics,
    accountingGate: "CLOSED",
  });
  const grant = decideContentGrant({
    orderRef: order.orderRef,
    actorRef: input.buyerActorRef,
    assetId: quote.protectedAssetId,
    recognition,
  });
  const creative = order.lineActors.find((row) => row.role === "creative");
  return {
    scope: "LOCAL_EVM_VERIFIED",
    baseSepoliaVerified: false,
    order,
    transactionHash: receipt.transactionHash,
    recognition,
    grant,
    libraryVisible: libraryEntry(grant).visible,
    creativeBalance: creative ? await input.chain.balanceOf(creative.account) : 0n,
    treasuryBalance: treasury ? await input.chain.balanceOf(treasury.account) : 0n,
    reconciliationStatus: preview.status,
  };
}

function assessConnected(payer: Address, chainId: number, expected: number) {
  if (!payer) return { proceed: false as const, reason: "WALLET_DISCONNECTED" as const };
  if (chainId !== expected) return { proceed: false as const, reason: "CHAIN_CHANGED" as const };
  return { proceed: true as const, reason: "SESSION_OK" as const };
}

export async function withLocalAtomicChain<T>(run: (chain: LocalAtomicChain) => Promise<T>): Promise<T> {
  const chain = await startLocalAtomicChain();
  try {
    return await run(chain);
  } finally {
    await chain.close();
  }
}
