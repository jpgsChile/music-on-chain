import type { PrismaClient } from "@prisma/client";
import { FanEconomyError } from "@/lib/domain/fanEconomy/errors";

export function evidenceLanes(input: { historicalTestnetId?: string | null; mocPayoutId?: string | null }) {
  return {
    historicalTestnet: input.historicalTestnetId ?? null,
    mocExecution: input.mocPayoutId ?? null,
    confirmedByHistoricalEvidence: false as const,
  };
}

export function confirmPayoutFromHistoricalEvidence(): never {
  throw new FanEconomyError("HISTORICAL_EVIDENCE_NOT_EXECUTION");
}

export async function reconcileStellarPayout(actorRef: string, payoutId: string, prisma: PrismaClient) {
  const intent = await prisma.stellarPayoutIntent.findUnique({ where: { id: payoutId } });
  if (!intent || intent.actorRef !== actorRef) throw new FanEconomyError("FORBIDDEN");
  if (intent.executionStatus !== "NOT_SUBMITTED") return intent;
  return prisma.stellarPayoutIntent.update({
    where: { id: intent.id },
    data: { reconciliationNote: "not_submitted_no_chain_lookup" },
  });
}
