import { NextRequest, NextResponse } from "next/server";
import {
  currentSalesFeePolicy,
  distributionRuleFromRelease,
  money,
  moneyToJson,
  recordRevenueOnce,
  type AssessedRevenue,
  type DistributionRule,
} from "@/lib/domain/economics";
import { requireExistingTreasuryActor } from "@/lib/domain/economics/treasury";
import { getEconomicsStore } from "@/lib/domain/economics/runtime";
import { resolveOwnedMusicalContext } from "@/lib/domain/releaseRepository";
import { isActorSession, requireActorSession } from "@/lib/auth/actorSession";
import { logDomainEvent } from "@/lib/observability/domainLog";
import { getPrisma } from "@/lib/db";

function revenuePayload(assessed: AssessedRevenue) {
  return {
    revenueId: assessed.revenue.revenueId,
    workId: assessed.revenue.workId ?? null,
    releaseId: assessed.revenue.releaseId ?? null,
    gross: moneyToJson(assessed.revenue.gross),
    funding: assessed.revenue.funding ?? null,
    policyId: assessed.revenue.policyId,
    policyVersion: assessed.revenue.policyVersion,
    protocolFeeBps: assessed.assessment.policy.protocolFeeBps,
    net: moneyToJson(assessed.assessment.netDistributable),
    buyerPays: moneyToJson(assessed.assessment.buyerPays),
    fees: assessed.assessment.fees.map((line) => ({
      kind: line.kind,
      bps: line.bps,
      borneBy: line.borneBy,
      amount: moneyToJson(line.amount),
    })),
    entitlements: assessed.entitlements.map((row) => ({
      ...row,
      amount: moneyToJson(row.amount),
    })),
  };
}

export async function POST(request: NextRequest) {
  const session = await requireActorSession(request);
  if (!isActorSession(session)) return session;
  const actorRef = session.actorRef;

  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const units = body.grossUnits ?? body.units;
  const asset = typeof body.asset === "string" ? body.asset : "USDC";
  const scale = Number.isInteger(body.scale) ? body.scale : 6;
  const shares = Array.isArray(body.shares) ? body.shares : null;

  const context = await resolveOwnedMusicalContext(actorRef, {
    workId: typeof body.workId === "string" ? body.workId : null,
    releaseId: typeof body.releaseId === "string" ? body.releaseId : null,
  });
  if ("error" in context) {
    return NextResponse.json({ ok: false, error: context.error }, { status: 400 });
  }

  const policy = currentSalesFeePolicy();
  const requestedRevenueId = typeof body.revenueId === "string" ? body.revenueId : "";
  if (requestedRevenueId) {
    const existing = await getEconomicsStore().getRevenue(requestedRevenueId);
    if (existing) {
      return NextResponse.json({ ok: true, value: revenuePayload(existing) });
    }
  }

  let rule: DistributionRule;
  try {
    if (context.releaseId) {
      rule = await distributionRuleFromRelease(context.releaseId, getPrisma());
    } else if (shares) {
      rule = {
        ruleId: typeof body.ruleId === "string" ? body.ruleId : "posted-rule",
        shares: shares.map((share: { actorRef?: string; bps?: number; sourceKind?: string; sourceId?: string }) => ({
          actorRef: String(share.actorRef ?? ""),
          bps: Number(share.bps),
          source: {
            kind: (share.sourceKind as DistributionRule["shares"][number]["source"]["kind"]) || "rule",
            id: share.sourceId,
          },
        })),
      };
    } else {
      rule = {
        ruleId: "solo-recorder",
        shares: [{ actorRef, bps: 10_000, source: { kind: "rule" } }],
      };
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "DISTRIBUTION_FAILED";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }

  let protocolBeneficiary: string | undefined;
  if (policy.protocolFeeBps > 0) {
    try {
      protocolBeneficiary = await requireExistingTreasuryActor(process.env, async (ref) => {
        const actor = await getPrisma().actor.findUnique({ where: { actorRef: ref } });
        return actor != null;
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : "TREASURY_ACTOR_UNCONFIGURED";
      return NextResponse.json({ ok: false, error: message }, { status: 400 });
    }
  }

  try {
    const assessed = await recordRevenueOnce(getEconomicsStore(), {
      revenueId: typeof body.revenueId === "string" ? body.revenueId : `rev:${crypto.randomUUID()}`,
      distributionId:
        typeof body.distributionId === "string" ? body.distributionId : `dist:${crypto.randomUUID()}`,
      gross: money(String(units ?? "0"), asset, scale),
      policy,
      protocolBeneficiary,
      funding: "declared",
      rule,
      occurredAt: typeof body.occurredAt === "string" ? body.occurredAt : new Date().toISOString(),
      sale:
        typeof body.saleId === "string"
          ? {
              saleId: body.saleId,
              occurredAt: new Date().toISOString(),
              workId: context.workId,
              releaseId: context.releaseId,
            }
          : undefined,
      workId: context.workId,
      releaseId: context.releaseId,
    });
    logDomainEvent("economics.revenue", {
      actorRef,
      revenueId: assessed.revenue.revenueId,
      workId: assessed.revenue.workId,
      releaseId: assessed.revenue.releaseId,
      entitlements: assessed.entitlements.length,
    });
    return NextResponse.json({ ok: true, value: revenuePayload(assessed) });
  } catch (error) {
    const message = error instanceof Error ? error.message : "REVENUE_FAILED";
    const status = message === "DUPLICATE_REVENUE" ? 409 : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
