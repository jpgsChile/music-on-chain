import { NextRequest, NextResponse } from "next/server";
import { isActorSession, requireActorSession } from "@/lib/auth/actorSession";
import { requireExistingTreasuryActor } from "@/lib/domain/economics/treasury";
import { getPrisma } from "@/lib/db";
import { assertOrderBody, assertSimulationPermitted, parseAtomicUnits, refuseRealSettlement } from "@/lib/domain/payments/simulation/guard";
import { assertSimulationRateLimit } from "@/lib/domain/payments/simulation/rateLimit";
import {
  createSimulatedPurchaseOrder,
  ensureSimulatedPaymentSchema,
  readSimulatedPurchaseOrder,
  submitSimulatedAttempt,
} from "@/lib/domain/payments/simulation/service";
import type { SimulatedTenderAction } from "@/lib/domain/payments/simulation/provider";

const PUBLIC_ERRORS = new Set([
  "ACTION_FORBIDDEN",
  "ASSET_MISMATCH",
  "ATOMIC_UNITS_REQUIRED",
  "CLIENT_FIELD_FORBIDDEN",
  "CSRF",
  "EVIDENCE_KEY_REQUIRED",
  "EVIDENCE_REPLAY",
  "IDEMPOTENCY_CONFLICT",
  "IDEMPOTENCY_KEY_REQUIRED",
  "INVALID_BODY",
  "ORDER_EXPIRED",
  "ORDER_FORBIDDEN",
  "ORDER_NOT_FOUND",
  "ORDER_NOT_OPEN",
  "RATE_LIMITED",
  "RELEASE_NOT_FOUND",
  "RELEASE_REQUIRED",
  "SIMULATED_SETTLEMENT_FORBIDDEN",
  "SIMULATION_DATABASE_FORBIDDEN",
  "SIMULATION_DISABLED",
  "SIMULATION_FORBIDDEN",
  "TREASURY_ACTOR_NOT_FOUND",
]);

export function simulationError(error: unknown): NextResponse {
  const raw = error instanceof Error ? error.message : "";
  const message = PUBLIC_ERRORS.has(raw) ? raw : "SIMULATION_FAILED";
  const status =
    message === "ORDER_FORBIDDEN" ||
    message === "SIMULATION_FORBIDDEN" ||
    message === "SIMULATED_SETTLEMENT_FORBIDDEN" ||
    message === "SIMULATION_DISABLED" ||
    message === "SIMULATION_DATABASE_FORBIDDEN" ||
    message === "CSRF"
      ? 403
      : message === "ORDER_NOT_FOUND"
        ? 404
        : message === "RATE_LIMITED"
          ? 429
          : message === "SIMULATION_FAILED"
            ? 500
            : 400;
  return NextResponse.json({ ok: false, error: message }, { status });
}

function assertSameOrigin(request: NextRequest): void {
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    throw new Error("CSRF");
  }
}

export async function POST(request: NextRequest) {
  try {
    assertSimulationPermitted(process.env);
  } catch (error) {
    return simulationError(error);
  }
  const session = await requireActorSession(request);
  if (!isActorSession(session)) return session;
  try {
    assertSameOrigin(request);
    assertSimulationRateLimit(session.actorRef);
  } catch (error) {
    return simulationError(error);
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "INVALID_BODY" }, { status: 400 });
  }
  try {
    const fields = assertOrderBody(body as Record<string, unknown>);
    const prisma = getPrisma();
    await ensureSimulatedPaymentSchema(prisma, process.env);
    const treasuryActorRef = await requireExistingTreasuryActor(process.env, async (actorRef) => {
      const actor = await prisma.actor.findUnique({ where: { actorRef } });
      return actor != null;
    });
    const order = await createSimulatedPurchaseOrder(prisma, {
      env: process.env,
      buyerActorRef: session.actorRef,
      releaseId: fields.releaseId,
      idempotencyKey: fields.idempotencyKey,
      treasuryActorRef,
    });
    return NextResponse.json({ ok: true, value: order });
  } catch (error) {
    return simulationError(error);
  }
}

export async function readOrder(request: NextRequest, orderId: string) {
  try {
    assertSimulationPermitted(process.env);
    const session = await requireActorSession(request);
    if (!isActorSession(session)) return session;
    assertSimulationRateLimit(session.actorRef);
    const order = await readSimulatedPurchaseOrder(getPrisma(), {
      env: process.env,
      orderId,
      actorRef: session.actorRef,
    });
    return NextResponse.json({ ok: true, value: order });
  } catch (error) {
    return simulationError(error);
  }
}

export async function postAttempt(request: NextRequest, orderId: string) {
  try {
    assertSimulationPermitted(process.env);
  } catch (error) {
    return simulationError(error);
  }
  const session = await requireActorSession(request);
  if (!isActorSession(session)) return session;
  try {
    assertSameOrigin(request);
    assertSimulationRateLimit(session.actorRef);
  } catch (error) {
    return simulationError(error);
  }
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "INVALID_BODY" }, { status: 400 });
  }
  const record = body as Record<string, unknown>;
  if ("funding" in record || "fundingStatus" in record || record.verified === true) {
    return NextResponse.json({ ok: false, error: "CLIENT_FIELD_FORBIDDEN" }, { status: 400 });
  }
  try {
    if (record.action === "settle") {
      refuseRealSettlement();
    }
    if (record.action === "download") {
      await readSimulatedPurchaseOrder(getPrisma(), {
        env: process.env,
        orderId,
        actorRef: session.actorRef,
      });
      return NextResponse.json({
        ok: true,
        value: { access: "SIMULATED_ACCESS_WITHHELD", file: null },
      });
    }
    const action = record.action;
    if (action !== "observe" && action !== "accept" && action !== "reject") {
      throw new Error("ACTION_FORBIDDEN");
    }
    if (typeof record.evidenceKey !== "string") throw new Error("EVIDENCE_KEY_REQUIRED");
    const result = await submitSimulatedAttempt(getPrisma(), {
      env: process.env,
      orderId,
      actorRef: session.actorRef,
      evidenceKey: record.evidenceKey,
      action: action as SimulatedTenderAction,
      tenderUnits: parseAtomicUnits(record.atomicUnits),
    });
    return NextResponse.json({ ok: true, value: result });
  } catch (error) {
    return simulationError(error);
  }
}
