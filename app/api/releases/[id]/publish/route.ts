import { NextRequest, NextResponse } from "next/server";
import { isProfileAdminContext, requireProfileAdmin } from "@/lib/auth/requireProfileAdmin";
import { getPrisma } from "@/lib/db";
import {
  HTTP_PUBLISH_ENDPOINT_STATUS,
  auditHttpPublishBypassAttempt,
  isHttpPublishEndpointEnabled,
  isPublishPolicyFormallyAccepted,
} from "@/lib/domain/release/publishActivation";
import { getReleaseForProfile } from "@/lib/domain/release/draftService";
import { publishRelease, PublishServiceError } from "@/lib/domain/release/publishService";
import { sanitizeReleaseForClient } from "@/lib/domain/release/releaseHttp";

type RouteCtx = { params: Promise<{ id: string }> };

/**
 * POST /api/releases/:id/publish
 *
 * D-G4-01…07 are ACCEPTED for domain evaluation, but the HTTP endpoint for
 * end users remains inactive until B6 (`isHttpPublishEndpointEnabled`).
 * Client cannot activate via body/query/header.
 */
export async function POST(request: NextRequest, ctx: RouteCtx) {
  const { id: releaseId } = await ctx.params;
  const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;

  const artistProfileId =
    (typeof body.artistProfileId === "string" && body.artistProfileId.trim()) ||
    request.nextUrl.searchParams.get("artistProfileId")?.trim() ||
    "";
  if (!artistProfileId) {
    return NextResponse.json(
      { ok: false, error: "ARTIST_PROFILE_REQUIRED" },
      { status: 400 }
    );
  }

  const admin = await requireProfileAdmin(request, artistProfileId);
  if (!isProfileAdminContext(admin)) return admin;

  const clientTriedBypass =
    body.activateProposedRules === true ||
    body.activateProposedRules === "true" ||
    request.nextUrl.searchParams.get("activateProposedRules") === "true" ||
    request.headers.get("x-activate-proposed-rules") === "1" ||
    request.headers.get("x-moc-g4-publish-accepted") === "1" ||
    request.headers.get("x-moc-enable-http-publish") === "1";

  // B6 gate: HTTP publish stays closed until an explicit server activation.
  auditHttpPublishBypassAttempt({ releaseId, clientTriedBypass });
  if (!isHttpPublishEndpointEnabled()) {
    return NextResponse.json(
      {
        ok: false,
        error: "PUBLISH_HTTP_INACTIVE",
        detail: `HTTP publish ${HTTP_PUBLISH_ENDPOINT_STATUS}; D-G4 decisions ACCEPTED for domain only`,
        clientBypassIgnored: clientTriedBypass || undefined,
      },
      { status: 403 }
    );
  }

  const formallyAccepted = isPublishPolicyFormallyAccepted();
  if (!formallyAccepted) {
    return NextResponse.json(
      {
        ok: false,
        error: "PUBLISH_GATE_INACTIVE",
        detail: "D-G4 decisions not formally accepted",
        clientBypassIgnored: clientTriedBypass || undefined,
      },
      { status: 403 }
    );
  }

  try {
    const existing = await getReleaseForProfile(
      {
        releaseId,
        actorRef: admin.session.actorRef,
        artistProfileId: admin.profile.id,
      },
      getPrisma()
    );
    if (!existing) {
      return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
    }

    // Consent hashes from the client are never trusted as sufficient proof.
    if (typeof body.ownerSelfConsentHash === "string" || typeof body.consentHash === "string") {
      return NextResponse.json(
        { ok: false, error: "CLIENT_CONSENT_HASH_REJECTED" },
        { status: 400 }
      );
    }

    const result = await publishRelease(
      {
        releaseId,
        actorRef: admin.session.actorRef,
        artistProfileId: admin.profile.id,
        publishIdempotencyKey:
          typeof body.publishIdempotencyKey === "string"
            ? body.publishIdempotencyKey.trim()
            : request.headers.get("idempotency-key")?.trim() || undefined,
        activateProposedRules: true,
      },
      getPrisma()
    );

    return NextResponse.json({
      ok: true,
      idempotent: result.idempotent,
      value: sanitizeReleaseForClient(result.release as unknown as Record<string, unknown>),
    });
  } catch (e) {
    if (e instanceof PublishServiceError) {
      const status =
        e.code === "NOT_AUTHORIZED" || e.code === "NOT_FOUND"
          ? 404
          : e.code === "POLICY_DENIED"
            ? 422
            : e.code === "DECISION_GATE_INACTIVE"
              ? 403
              : 409;
      return NextResponse.json(
        { ok: false, error: e.code, denials: e.denials },
        { status }
      );
    }
    console.error("[POST /api/releases/:id/publish]", e instanceof Error ? e.name : "error");
    return NextResponse.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}
