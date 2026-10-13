import { NextRequest, NextResponse } from "next/server";
import { isActorSession, requireActorSession } from "@/lib/auth/actorSession";
import { getPrisma } from "@/lib/db";
import { assertStudioRateLimit } from "@/lib/domain/sovereignty/rateLimit";
import { createStudioSovereignty } from "@/lib/domain/sovereignty/studio";

export async function GET(request: NextRequest) {
  const session = await requireActorSession(request);
  if (!isActorSession(session)) return session;
  try {
    const value = await createStudioSovereignty(getPrisma()).overview(session.actorRef);
    return NextResponse.json({ ok: true, value });
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: NextRequest) {
  const session = await requireActorSession(request);
  if (!isActorSession(session)) return session;
  const origin = request.headers.get("origin");
  if (origin && origin !== request.nextUrl.origin) {
    return NextResponse.json({ ok: false, error: "CSRF" }, { status: 403 });
  }
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ ok: false, error: "INVALID_BODY" }, { status: 400 });
  }
  if ("onBehalfOf" in body) {
    return NextResponse.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
  }
  if (typeof body.actorRef === "string" && body.actorRef !== session.actorRef) {
    return NextResponse.json({ ok: false, error: "FORBIDDEN" }, { status: 403 });
  }
  try {
    assertStudioRateLimit(session.actorRef);
    const studio = createStudioSovereignty(getPrisma());
    const action = body.action;
    if (action === "declare") {
      const value = await studio.declare(session.actorRef, {
        objectKind: String(body.objectKind ?? ""),
        objectId: String(body.objectId ?? ""),
        kind: String(body.kind ?? ""),
        statement: String(body.statement ?? ""),
      });
      return NextResponse.json({ ok: true, value });
    }
    if (action === "invite") {
      const parties = Array.isArray(body.parties) ? body.parties.filter((party): party is string => typeof party === "string") : [];
      const value = await studio.invite(session.actorRef, String(body.claimId ?? ""), parties);
      return NextResponse.json({ ok: true, value });
    }
    if (action === "consent") {
      const value = await studio.consent(session.actorRef, String(body.claimId ?? ""), String(body.payloadHash ?? ""));
      return NextResponse.json({ ok: true, value });
    }
    if (action === "agreement") {
      const claimIds = Array.isArray(body.claimIds) ? body.claimIds.filter((id): id is string => typeof id === "string") : [];
      const value = await studio.openAgreement(session.actorRef, claimIds);
      return NextResponse.json({ ok: true, value });
    }
    if (action === "close") {
      const value = await studio.closeAgreement(session.actorRef, String(body.agreementId ?? ""));
      return NextResponse.json({ ok: true, value });
    }
    if (action === "dispute") {
      const value = await studio.openDispute(session.actorRef, String(body.claimId ?? ""), String(body.reason ?? ""));
      return NextResponse.json({ ok: true, value });
    }
    if (action === "export") {
      const value = await studio.exportPackage(session.actorRef, body.includeAmounts === true);
      return NextResponse.json({ ok: true, value });
    }
    return NextResponse.json({ ok: false, error: "UNKNOWN_ACTION" }, { status: 400 });
  } catch (error) {
    return failure(error);
  }
}

function failure(error: unknown) {
  const code = error instanceof Error ? error.message : "FAILED";
  const status =
    code === "FORBIDDEN" || code === "CSRF"
      ? 403
      : code === "RATE_LIMITED"
        ? 429
        : code === "UNKNOWN_CLAIM" || code === "UNKNOWN_AGREEMENT"
          ? 404
          : code === "STATEMENT_IMMUTABLE" ||
              code === "CONSENT_VERSION_MISMATCH" ||
              code === "CONSENT_REUSED" ||
              code === "PARTIES_FROZEN" ||
              code === "STALE_VERSION" ||
              code === "AGREEMENT_NOT_ACCEPTED" ||
              code === "INVALID_CLAIM_TRANSITION"
            ? 409
            : 400;
  return NextResponse.json({ ok: false, error: code }, { status });
}
