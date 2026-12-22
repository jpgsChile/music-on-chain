import { NextRequest, NextResponse } from "next/server";
import { isActorSession, requireActorSession } from "@/lib/auth/actorSession";
import { PRIVY_ISSUER } from "@/lib/c-bind/fromPrivy";
import { FanEconomyError, isFanEconomyError } from "@/lib/domain/fanEconomy/errors";
import {
  acceptMission,
  artistDesk,
  authorizeReward,
  createCampaign,
  createMission,
  fanDesk,
  inviteCampaignFan,
  recordVerification,
  releaseReward,
  reverseRedemption,
  submitEvidence,
  traceRedemption,
} from "@/lib/fan-economy/service";
import { configuredTrust } from "@/lib/fan-economy/trust/configured";
import { readTestnetProof } from "@/lib/fan-economy/trust/testnetProof";
import { reconcileForActor } from "@/lib/fan-economy/materialization/publish";
import { completeRedeemReward } from "@/lib/fan-economy/redeemApplication";
import { ingestConfiguredContractEvents } from "@/lib/fan-economy/events/ingest";
import { acceptedMaterializationBody, canonicalFanForReader } from "@/lib/fan-economy/materialization/access";
import { readProofCard } from "@/lib/fan-economy/materialization/proofCard";
import { reconcileRedemption } from "@/lib/fan-economy/trust/flow";
import { getPrisma } from "@/lib/db";
import {
  ensureInstawardsDemoWallet,
  instawardsDemoConfig,
  readInstawardsDemo,
  requestInstawardsDemoClaim,
} from "@/lib/fan-economy/instawardsDemo";
import {
  accountReaderFromEnv,
  beginStellarWalletChallenge,
  readStellarFanView,
  syncStellarProviderAssociation,
  verifyStellarWalletOwnership,
} from "@/lib/fan-economy/stellar/wallet";
import { privyDirectoryCredentials, providerDirectoryFromEnv } from "@/lib/fan-economy/stellar/privyDirectory";
import { listStellarPayouts } from "@/lib/fan-economy/stellar/payout";
import {
  confirmPayoutFromHistoricalEvidence,
  reconcileStellarPayout,
} from "@/lib/fan-economy/stellar/reconcile";

function fail(error: unknown) {
  if (isFanEconomyError(error)) {
    const status =
      error.code === "FORBIDDEN" ||
      error.code === "PAYOUT_RESERVATION_DISABLED" ||
      error.code === "FAN_CANNOT_SELF_VERIFY" ||
      error.code === "VERIFICATION_AUTHORITY_DENIED" ||
      error.code === "NOT_INVITED"
        ? 403
        : error.code === "CONCURRENCY_CONFLICT" ||
            error.code.endsWith("PAYLOAD_CONFLICT") ||
            error.code === "ADDRESS_IN_USE" ||
            error.code === "CHALLENGE_CHANGED" ||
            error.code === "PAYOUT_RESERVATION_CONFLICT" ||
            error.code === "WALLET_ALREADY_BOUND" ||
            error.code === "EVIDENCE_URL_TAKEN" ||
            error.code === "VERIFICATION_ALREADY_RESOLVED" ||
            error.code === "CAMPAIGN_FULL" ||
            error.code === "CAMPAIGN_ALREADY_JOINED"
          ? 409
          : error.code === "STELLAR_PROVIDER_UNAVAILABLE" ? 503 : 400;
    return NextResponse.json({ ok: false, error: error.code }, { status });
  }
  console.error("[fan-economy]", error);
  return NextResponse.json({ ok: false, error: "FAILED" }, { status: 500 });
}

function amount(body: Record<string, unknown>) {
  return {
    units: BigInt(String(body.units ?? "")),
    scale: Number(body.scale),
    asset: String(body.asset ?? "").trim(),
  };
}

export async function GET(request: NextRequest) {
  const session = await requireActorSession(request);
  if (!isActorSession(session)) return session;
  const view = request.nextUrl.searchParams.get("view");
  try {
    if (view === "artist") {
      return NextResponse.json({ ok: true, campaigns: await artistDesk(session.actorRef) });
    }
    if (view === "testnet-proof") {
      return NextResponse.json({ ok: true, proof: await readTestnetProof() });
    }
    if (view === "materialization" || view === "trust") {
      const redemptionId = request.nextUrl.searchParams.get("redemptionId")?.trim() ?? "";
      const fanActorRef = await canonicalFanForReader(getPrisma(), session.actorRef, redemptionId);
      const card = await readProofCard(getPrisma(), { redemptionId, fanActorRef });
      return NextResponse.json({ ok: true, ...card });
    }
    if (view === "trace") {
      const redemptionId = request.nextUrl.searchParams.get("redemptionId")?.trim() ?? "";
      return NextResponse.json({ ok: true, value: await traceRedemption(session.actorRef, redemptionId) });
    }
    // Purchasing power is the PostgreSQL balance. The Soroban adapter refuses
    // getReward, and calling it here blanks the desk before any support.
    const prisma = getPrisma();
    const desk = await fanDesk(session.actorRef, prisma, null);
    const stellar = {
      ...(await readStellarFanView(session.actorRef, prisma, accountReaderFromEnv())),
      providerLookupEnabled: session.issuer === PRIVY_ISSUER && Boolean(privyDirectoryCredentials()),
      payouts: await listStellarPayouts(session.actorRef, prisma),
    };
    const demo = instawardsDemoConfig() ? await readInstawardsDemo(session.actorRef) : null;
    return NextResponse.json({ ok: true, ...desk, stellar, ...(demo ? { demo } : {}) });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: NextRequest) {
  const session = await requireActorSession(request);
  if (!isActorSession(session)) return session;
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "INVALID_BODY" }, { status: 400 });
  }
  const command = String((body as { command?: unknown }).command ?? "");
  const actorRef = session.actorRef;
  try {
    const demo = instawardsDemoConfig();
    const trust = configuredTrust();
    const prisma = getPrisma();
    switch (command) {
      case "beginStellarWalletChallenge":
        return NextResponse.json({
          ok: true,
          value: await beginStellarWalletChallenge(actorRef, prisma),
        });
      case "verifyStellarWalletOwnership":
        return NextResponse.json({
          ok: true,
          value: await verifyStellarWalletOwnership(actorRef, {
            publicAddress: String(body.publicAddress ?? ""),
            signature: String(body.signature ?? ""),
          }, prisma),
        });
      case "syncStellarProviderAssociation":
        if (session.issuer !== PRIVY_ISSUER) throw new FanEconomyError("FORBIDDEN");
        return NextResponse.json({
          ok: true,
          value: await syncStellarProviderAssociation(
            actorRef,
            session.subject,
            providerDirectoryFromEnv(),
            prisma,
          ),
        });
      case "enableDelegatedStellarSigning":
        throw new FanEconomyError("DELEGATED_SIGNING_DISABLED");
      case "ensureInstawardsDemoWallet":
      case "requestInstawardsDemoClaim": {
        if (!demo) return NextResponse.json({ ok: false, error: "UNKNOWN_COMMAND" }, { status: 400 });
        if (command === "ensureInstawardsDemoWallet") {
          await ensureInstawardsDemoWallet(actorRef, demo.pepper, prisma);
        } else {
          await requestInstawardsDemoClaim(actorRef, String(body.rewardEntitlementId ?? ""), prisma);
        }
        return NextResponse.json({ ok: true });
      }
      case "createCampaign":
        return NextResponse.json({
          ok: true,
          value: await createCampaign({
            artistActorRef: actorRef,
            title: String(body.title ?? ""),
            committed: amount(body),
            accessMode:
              body.accessMode === "invite" ||
              (body.seatLimit != null && String(body.seatLimit).trim() !== "")
                ? "invite"
                : "open",
            seatLimit:
              body.seatLimit == null || String(body.seatLimit).trim() === ""
                ? undefined
                : Number(body.seatLimit),
          }, prisma, trust),
        });
      case "createMission":
        return NextResponse.json({
          ok: true,
          value: await createMission({
            artistActorRef: actorRef,
            campaignId: String(body.campaignId ?? ""),
            title: String(body.title ?? ""),
            criterion: String(body.criterion ?? ""),
            maximumReward: amount(body),
            assignmentMode: body.assignmentMode === "policy-assign" ? "policy-assign" : "fan-accept",
            evidenceTemplate:
              body.evidenceTemplate === "digital-promotion" ? "digital-promotion" : "legacy-statement",
          }),
        });
      case "inviteCampaignFan":
        return NextResponse.json({
          ok: true,
          value: await inviteCampaignFan({
            artistActorRef: actorRef,
            campaignId: String(body.campaignId ?? ""),
            fanActorRef: String(body.fanActorRef ?? ""),
          }),
        });
      case "acceptMission": {
        const missionId = String(body.missionId ?? "");
        try {
          return NextResponse.json({
            ok: true,
            value: await acceptMission({ fanActorRef: actorRef, missionId }, prisma),
          });
        } catch (error) {
          if (!isFanEconomyError(error) || error.code !== "ASSIGNMENT_EXISTS") throw error;
          const assignment = await prisma.missionAssignment.findUnique({
            where: { fanActorRef_missionId: { fanActorRef: actorRef, missionId } },
          });
          if (!assignment) throw error;
          return NextResponse.json({ ok: true, value: assignment });
        }
      }
      case "reconcileStellarPayout":
        return NextResponse.json({
          ok: true,
          value: await reconcileStellarPayout(actorRef, String(body.payoutId ?? ""), prisma),
        });
      case "submitStellarPayout":
        throw new FanEconomyError("SUBMISSION_NOT_AUTHORIZED");
      case "confirmStellarPayoutFromEvidence":
        return confirmPayoutFromHistoricalEvidence();
      case "reserveStellarPayout":
        throw new FanEconomyError("PAYOUT_RESERVATION_DISABLED");
      case "submitEvidence":
        return NextResponse.json({
          ok: true,
          value: await submitEvidence({
            fanActorRef: actorRef,
            assignmentId: String(body.assignmentId ?? ""),
            statement: String(body.statement ?? ""),
          }),
        });
      case "recordVerification": {
        if (body.outcome !== "accepted" && body.outcome !== "rejected") {
          throw new FanEconomyError("INVALID_VERIFICATION");
        }
        return NextResponse.json({
          ok: true,
          value: await recordVerification({
            verifierActorRef: actorRef,
            assignmentId: String(body.assignmentId ?? ""),
            evidenceId: String(body.evidenceId ?? ""),
            outcome: body.outcome,
            reason: typeof body.reason === "string" ? body.reason : undefined,
          }),
        });
      }
      case "authorizeReward":
        return NextResponse.json({
          ok: true,
          value: await authorizeReward({
            artistActorRef: actorRef,
            assignmentId: String(body.assignmentId ?? ""),
            amount: amount(body),
          }, prisma, trust),
        });
      case "releaseReward":
        return NextResponse.json({
          ok: true,
          value: await releaseReward({
            fanActorRef: actorRef,
            rewardEntitlementId: String(body.rewardEntitlementId ?? ""),
            amount: amount(body),
            commandId: String(body.commandId ?? ""),
          }, prisma, trust),
        });
      case "redeemReward": {
        const value = await completeRedeemReward({
          fanActorRef: actorRef,
          rewardEntitlementId: String(body.rewardEntitlementId ?? ""),
          amount: amount(body),
          redemptionId: String(body.redemptionId ?? ""),
          releaseId: String(body.releaseId ?? ""),
        }, prisma);
        return NextResponse.json({ ok: true, value });
      }
      case "ingestContractEvents": {
        const result = await ingestConfiguredContractEvents(prisma);
        if ("status" in result) return NextResponse.json({ ok: true, result });
        const counts = result.outcomes.reduce<Record<string, number>>((totals, outcome) => {
          totals[outcome] = (totals[outcome] ?? 0) + 1;
          return totals;
        }, {});
        return NextResponse.json({ ok: true, result: { counts, lastLedger: result.lastLedger, advanced: result.advanced } });
      }
      case "materializeRedemption":
      case "reconcileMaterialization": {
        const { redemptionId } = acceptedMaterializationBody(body);
        const result = await reconcileForActor({ actorRef, redemptionId }, prisma);
        return NextResponse.json({ ok: true, decision: result.decision, proof: result.proof });
      }
      case "reverseRedemption":
        return NextResponse.json({
          ok: true,
          value: await reverseRedemption({
            fanActorRef: actorRef,
            redemptionId: String(body.redemptionId ?? ""),
          }, prisma, trust),
        });
      case "reconcileRedemption":
        if (!trust) throw new FanEconomyError("TRUST_NOT_CONFIGURED");
        return NextResponse.json({
          ok: true,
          value: await reconcileRedemption({
            fanActorRef: actorRef,
            redemptionId: String(body.redemptionId ?? ""),
            releaseId: String(body.releaseId ?? ""),
            rewardEntitlementId: String(body.rewardEntitlementId ?? ""),
            amount: amount(body),
          }, prisma, trust),
        });
      default:
        return NextResponse.json({ ok: false, error: "UNKNOWN_COMMAND" }, { status: 400 });
    }
  } catch (error) {
    return fail(error);
  }
}
