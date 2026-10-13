import type { ActorRef } from "../../types";
import type { Money } from "../money";
import { settleEntitlementOnce } from "../engine";
import type { EconomicsStore } from "../store";
import type { EconomicEntitlement, PaymentRecord, SettlementRecord } from "../types";
import {
  createExecutionRequest,
  createSettlementIntent,
  intentMatchesEntitlement,
  requestDerivesFromIntent,
} from "./intent";
import { settlementEvidenceMismatch } from "./evidence";
import { isSimulatedMockReceipt } from "./semantics";
import { isBaseSettlementAdapter } from "./sessionSettlement";
import type { ExecutionStore } from "./store";
import { assertTransition, outcomeToLifecycle } from "./transitions";
import type {
  ExecutionLifecycle,
  ExecutionMode,
  ExecutionRequest,
  SettlementExecutionAdapter,
  SettlementIntent,
  SettlementReceipt,
} from "./types";

export type ExecuteSettlementResult = {
  intent: SettlementIntent;
  request: ExecutionRequest;
  receipt: SettlementReceipt;
  entitlement: EconomicEntitlement;
  settlement?: SettlementRecord;
  payment?: PaymentRecord;
};

export async function openSettlementIntent(
  economics: EconomicsStore,
  execution: ExecutionStore,
  input: {
    entitlementId: string;
    actorRef: ActorRef;
    intentRef?: string;
    occurredAt?: string;
    trustRedemption?: {
      getRedemption(redemptionId: string): Promise<{ status: "committed" | "locked" | "reversed" } | null>;
    } | null;
  }
): Promise<SettlementIntent> {
  const entitlement = await economics.getEntitlement(input.entitlementId);
  if (!entitlement) throw new Error("ENTITLEMENT_NOT_FOUND");
  if (entitlement.actorRef !== input.actorRef) throw new Error("NOT_BENEFICIARY");
  if (input.trustRedemption) {
    const revenue = await economics.getRevenue(entitlement.revenueId);
    if (revenue?.revenue.origin.kind === "redemption") {
      const record = await input.trustRedemption.getRedemption(revenue.revenue.origin.id);
      if (!record || record.status !== "locked") throw new Error("REDEMPTION_NOT_LOCKED");
    }
  }

  const existing = await execution.getIntentByEntitlement(entitlement.entitlementId);
  if (existing) return existing;
  if (entitlement.status !== "accrued") throw new Error("ENTITLEMENT_NOT_ACCRUED");

  const intent = createSettlementIntent({
    intentRef: input.intentRef ?? `intent:${entitlement.entitlementId}`,
    entitlement,
    occurredAt: input.occurredAt,
  });
  await execution.putIntent(intent);
  return intent;
}

export async function applyExecutionReceipt(input: {
  economics: EconomicsStore;
  execution: ExecutionStore;
  intent: SettlementIntent;
  request: ExecutionRequest;
  entitlement: EconomicEntitlement;
  receipt: SettlementReceipt;
  previousLifecycle?: ExecutionLifecycle;
  settlementId?: string;
  occurredAt?: string;
}): Promise<ExecuteSettlementResult> {
  let receipt = input.receipt;
  if (receipt.intentRef !== input.intent.intentRef) {
    throw new Error("RECEIPT_INTENT_MISMATCH");
  }
  if (receipt.requestRef !== input.request.requestRef) {
    throw new Error("RECEIPT_REQUEST_MISMATCH");
  }
  if (!intentMatchesEntitlement(input.intent, input.entitlement)) {
    throw new Error("INTENT_ENTITLEMENT_MISMATCH");
  }
  if (!requestDerivesFromIntent(input.request, input.intent)) {
    throw new Error("REQUEST_INTENT_MISMATCH");
  }

  if (receipt.status === "CONFIRMED" && !isSimulatedMockReceipt(receipt)) {
    const mismatch = settlementEvidenceMismatch(receipt, input.request, input.intent);
    if (mismatch) {
      receipt = {
        ...receipt,
        status: "UNKNOWN",
        metadata: { ...receipt.metadata, evidence: mismatch },
      };
    } else {
      const revenue = await input.economics.getRevenue(input.entitlement.revenueId);
      if (revenue?.revenue.funding !== "verified") {
        throw new Error("DECLARED_REVENUE_NOT_SETTLEABLE");
      }
    }
  }

  const from = input.previousLifecycle ?? (await input.execution.lifecycle(input.intent.intentRef));
  const to = outcomeToLifecycle(receipt.status);
  assertTransition(from, to);
  await input.execution.putReceipt(receipt);

  if (isSimulatedMockReceipt(receipt) || receipt.status !== "CONFIRMED") {
    return {
      intent: input.intent,
      request: input.request,
      receipt,
      entitlement: input.entitlement,
    };
  }

  if (await input.economics.hasSettlementFor(input.entitlement.entitlementId)) {
    throw new Error("ENTITLEMENT_ALREADY_SETTLED");
  }

  const completed = settleEntitlementOnce(
    input.entitlement,
    input.settlementId ?? `set:${input.intent.intentRef}`,
    input.request.executionMode === "on-chain" ? "on-chain" : "off-chain",
    input.request.destinationCapability,
    input.occurredAt ?? receipt.occurredAt
  );
  await input.economics.putEntitlement(completed.entitlement);
  await input.economics.putSettlement(completed.settlement, completed.payment);
  return {
    intent: input.intent,
    request: input.request,
    receipt,
    entitlement: completed.entitlement,
    settlement: completed.settlement,
    payment: completed.payment,
  };
}

export async function executeSettlementIntent(input: {
  economics: EconomicsStore;
  execution: ExecutionStore;
  adapter: SettlementExecutionAdapter;
  intentRef: string;
  actorRef: ActorRef;
  destinationCapability?: string | null;
  executionMode?: ExecutionMode;
  amount?: Money;
  requestRef?: string;
  settlementId?: string;
  occurredAt?: string;
}): Promise<ExecuteSettlementResult> {
  const intent = await input.execution.getIntent(input.intentRef);
  if (!intent) throw new Error("INTENT_NOT_FOUND");
  if (intent.actorRef !== input.actorRef) throw new Error("NOT_BENEFICIARY");

  const entitlement = await input.economics.getEntitlement(intent.entitlementId);
  if (!entitlement) throw new Error("ENTITLEMENT_NOT_FOUND");

  const latestRequestList = await input.execution.listRequests(intent.intentRef);
  const latestRequest = latestRequestList[latestRequestList.length - 1];
  const receipts = await input.execution.listReceipts(intent.intentRef);
  const latestAny = receipts[receipts.length - 1] ?? null;
  if (
    latestAny &&
    isSimulatedMockReceipt(latestAny) &&
    latestAny.status === "CONFIRMED" &&
    input.adapter.simulated
  ) {
    const simulatedRequest =
      latestRequestList.find((row) => row.requestRef === latestAny.requestRef) ?? latestRequest;
    if (simulatedRequest) {
      return {
        intent,
        request: simulatedRequest,
        receipt: latestAny,
        entitlement,
      };
    }
  }

  if (latestAny && (latestAny.status === "UNKNOWN" || latestAny.status === "SUBMITTED")) {
    const matched =
      latestRequestList.find((row) => row.requestRef === latestAny.requestRef) ?? latestRequest;
    if (matched && typeof input.adapter.reconcile === "function") {
      const result = await Promise.resolve(
        input.adapter.reconcile({ request: matched, previous: latestAny })
      );
      if (result.intentRef !== intent.intentRef || result.requestRef !== matched.requestRef) {
        throw new Error("ADAPTER_RESULT_MISMATCH");
      }
      return await applyExecutionReceipt({
        economics: input.economics,
        execution: input.execution,
        intent,
        request: matched,
        entitlement,
        receipt: {
          receiptRef: latestAny.receiptRef,
          intentRef: intent.intentRef,
          requestRef: matched.requestRef,
          executionMode: matched.executionMode,
          status: result.status,
          externalRef: result.externalRef ?? latestAny.externalRef,
          occurredAt: result.occurredAt,
          metadata: { ...latestAny.metadata, ...result.metadata },
        },
        previousLifecycle: latestAny.status === "UNKNOWN" ? "unknown" : "submitted",
        settlementId: input.settlementId,
        occurredAt: input.occurredAt,
      });
    }
    if (matched) {
      return { intent, request: matched, receipt: latestAny, entitlement };
    }
  }

  const lifecycle = await input.execution.lifecycle(intent.intentRef);
  const latestReceipt = [...receipts].reverse().find((row) => !isSimulatedMockReceipt(row)) ?? null;

  if (lifecycle === "confirmed" && latestReceipt && latestRequest) {
    return {
      intent,
      request: latestRequest,
      receipt: latestReceipt,
      entitlement,
    };
  }

  if ((lifecycle === "submitted" || lifecycle === "unknown") && latestReceipt && latestRequest) {
    if (typeof input.adapter.reconcile === "function") {
      const result = await Promise.resolve(
        input.adapter.reconcile({ request: latestRequest, previous: latestReceipt })
      );
      if (result.intentRef !== intent.intentRef || result.requestRef !== latestRequest.requestRef) {
        throw new Error("ADAPTER_RESULT_MISMATCH");
      }
      const receipt: SettlementReceipt = {
        receiptRef: latestReceipt.receiptRef,
        intentRef: intent.intentRef,
        requestRef: latestRequest.requestRef,
        executionMode: latestRequest.executionMode,
        status: result.status,
        externalRef: result.externalRef ?? latestReceipt.externalRef,
        occurredAt: result.occurredAt,
        metadata: { ...latestReceipt.metadata, ...result.metadata },
      };
      return await applyExecutionReceipt({
        economics: input.economics,
        execution: input.execution,
        intent,
        request: latestRequest,
        entitlement,
        receipt,
        previousLifecycle: lifecycle,
        settlementId: input.settlementId,
        occurredAt: input.occurredAt,
      });
    }
    return {
      intent,
      request: latestRequest,
      receipt: latestReceipt,
      entitlement,
    };
  }

  if (isBaseSettlementAdapter(input.adapter)) {
    const revenue = await input.economics.getRevenue(entitlement.revenueId);
    if (revenue?.revenue.funding !== "verified") {
      throw new Error("DECLARED_REVENUE_NOT_SETTLEABLE");
    }
  }

  const priorRequests = await input.execution.listRequests(intent.intentRef);
  const request = createExecutionRequest({
    requestRef: input.requestRef ?? `req:${intent.intentRef}:${priorRequests.length}`,
    intent,
    destinationCapability: input.destinationCapability,
    executionMode: input.executionMode ?? "off-chain",
    amount: input.amount,
    occurredAt: input.occurredAt,
  });
  await input.execution.putRequest(request);

  const result = await Promise.resolve(input.adapter.execute(request));
  if (result.intentRef !== intent.intentRef || result.requestRef !== request.requestRef) {
    throw new Error("ADAPTER_RESULT_MISMATCH");
  }

  const receipt: SettlementReceipt = {
    receiptRef: `rcpt:${request.requestRef}`,
    intentRef: intent.intentRef,
    requestRef: request.requestRef,
    executionMode: request.executionMode,
    status: result.status,
    externalRef: result.externalRef,
    occurredAt: result.occurredAt,
    metadata: result.metadata,
  };

  return await applyExecutionReceipt({
    economics: input.economics,
    execution: input.execution,
    intent,
    request,
    entitlement,
    receipt,
    previousLifecycle: lifecycle,
    settlementId: input.settlementId,
    occurredAt: input.occurredAt,
  });
}

export function rejectForeignReceipt(input: {
  intent: SettlementIntent;
  receipt: SettlementReceipt;
}): void {
  if (input.receipt.intentRef !== input.intent.intentRef) {
    throw new Error("RECEIPT_INTENT_MISMATCH");
  }
}
