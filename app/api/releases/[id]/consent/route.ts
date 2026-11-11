import { NextRequest, NextResponse } from "next/server";
import { isActorSession, requireActorSession } from "@/lib/auth/actorSession";
import { isProfileAdminContext, requireProfileAdmin } from "@/lib/auth/requireProfileAdmin";
import { getPrisma } from "@/lib/db";
import {
  ConsentServiceError,
  acceptParticipationConsent,
  getReleaseConsentBoard,
  requestParticipationConsent,
  revokeParticipationConsent,
} from "@/lib/domain/release/consentService";

type RouteCtx = { params: Promise<{ id: string }> };

function mapError(e: ConsentServiceError) {
  const status =
    e.code === "NOT_FOUND"
      ? 404
      : e.code === "NOT_AUTHORIZED" ||
          e.code === "ADMIN_PROXY_FORBIDDEN" ||
          e.code === "STATEMENT_MISMATCH" ||
          e.code === "CLIENT_HASH_REJECTED"
        ? 403
        : e.code === "NOT_DRAFT" || e.code === "PARTICIPANT_UNBOUND"
          ? 409
          : 400;
  return NextResponse.json({ ok: false, error: e.code }, { status });
}

/** GET — consent board for a release (profile admin). */
export async function GET(request: NextRequest, ctx: RouteCtx) {
  const { id: releaseId } = await ctx.params;
  const artistProfileId = request.nextUrl.searchParams.get("artistProfileId")?.trim() || "";
  if (!artistProfileId) {
    return NextResponse.json({ ok: false, error: "ARTIST_PROFILE_REQUIRED" }, { status: 400 });
  }
  const admin = await requireProfileAdmin(request, artistProfileId);
  if (!isProfileAdminContext(admin)) return admin;

  try {
    const board = await getReleaseConsentBoard(
      {
        releaseId,
        actorRef: admin.session.actorRef,
        artistProfileId: admin.profile.id,
      },
      getPrisma()
    );
    return NextResponse.json({ ok: true, value: board });
  } catch (e) {
    if (e instanceof ConsentServiceError) return mapError(e);
    console.error("[GET consent]", e instanceof Error ? e.name : "error");
    return NextResponse.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}

/**
 * POST — request | accept | revoke consent.
 * Accept uses the authenticated Actor only (no admin-on-behalf).
 */
export async function POST(request: NextRequest, ctx: RouteCtx) {
  const { id: releaseId } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const action = typeof body.action === "string" ? body.action : "";
  const participationId =
    typeof body.participationId === "string" ? body.participationId.trim() : "";

  if (!participationId) {
    return NextResponse.json({ ok: false, error: "PARTICIPATION_REQUIRED" }, { status: 400 });
  }

  try {
    if (action === "request") {
      const artistProfileId =
        (typeof body.artistProfileId === "string" && body.artistProfileId.trim()) || "";
      if (!artistProfileId) {
        return NextResponse.json({ ok: false, error: "ARTIST_PROFILE_REQUIRED" }, { status: 400 });
      }
      const admin = await requireProfileAdmin(request, artistProfileId);
      if (!isProfileAdminContext(admin)) return admin;

      // Ensure participation belongs to this release.
      const part = await getPrisma().participation.findFirst({
        where: { id: participationId, releaseId },
        select: { id: true },
      });
      if (!part) {
        return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
      }

      const value = await requestParticipationConsent(
        {
          participationId,
          actorRef: admin.session.actorRef,
          artistProfileId: admin.profile.id,
        },
        getPrisma()
      );
      return NextResponse.json({ ok: true, value });
    }

    if (action === "accept") {
      const session = await requireActorSession(request);
      if (!isActorSession(session)) return session;

      if (body.adminProxy === true || body.onBehalfOf) {
        return NextResponse.json({ ok: false, error: "ADMIN_PROXY_FORBIDDEN" }, { status: 403 });
      }

      const statementId = typeof body.statementId === "string" ? body.statementId.trim() : "";
      if (!statementId) {
        return NextResponse.json({ ok: false, error: "STATEMENT_REQUIRED" }, { status: 400 });
      }

      const part = await getPrisma().participation.findFirst({
        where: { id: participationId, releaseId },
        select: { id: true },
      });
      if (!part) {
        return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
      }

      const value = await acceptParticipationConsent(
        {
          participationId,
          actorRef: session.actorRef,
          statementId,
          clientPayloadHash:
            typeof body.payloadHash === "string" ? body.payloadHash.trim() : undefined,
          adminProxy: false,
        },
        getPrisma()
      );
      return NextResponse.json({
        ok: true,
        value: {
          participationId: value.consent.participationId,
          payloadHash: value.payloadHash,
          status: value.status,
          idempotent: value.idempotent,
        },
      });
    }

    if (action === "revoke") {
      const session = await requireActorSession(request);
      if (!isActorSession(session)) return session;

      const part = await getPrisma().participation.findFirst({
        where: { id: participationId, releaseId },
        select: { id: true },
      });
      if (!part) {
        return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
      }

      const value = await revokeParticipationConsent(
        { participationId, actorRef: session.actorRef },
        getPrisma()
      );
      return NextResponse.json({ ok: true, value });
    }

    return NextResponse.json({ ok: false, error: "UNKNOWN_ACTION" }, { status: 400 });
  } catch (e) {
    if (e instanceof ConsentServiceError) return mapError(e);
    console.error("[POST consent]", e instanceof Error ? e.name : "error");
    return NextResponse.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}
