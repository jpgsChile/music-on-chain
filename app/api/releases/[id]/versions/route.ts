import { NextRequest, NextResponse } from "next/server";
import { isProfileAdminContext, requireProfileAdmin } from "@/lib/auth/requireProfileAdmin";
import { getPrisma } from "@/lib/db";
import { hasClientAuthorityFields } from "@/lib/domain/release/clientAuthority";
import { createSuccessorDraft, DraftServiceError } from "@/lib/domain/release/draftService";
import { sanitizeReleaseForClient } from "@/lib/domain/release/releaseHttp";

type RouteCtx = { params: Promise<{ id: string }> };

/**
 * POST /api/releases/:id/versions
 *
 * Creates a DRAFT successor of a PUBLISHED release. Does not publish,
 * mint, or open checkout. The session actor and the authorized profile
 * own the new row. Client fields cannot choose the owner, the version,
 * or a different origin.
 *
 * Validation order (preserved): JSON → authority fields → profile selector →
 * idempotency key → AuthZ → domain successor. Do not reorder for DRAFT Auth-first.
 */
export async function POST(request: NextRequest, ctx: RouteCtx) {
  const { id: originReleaseId } = await ctx.params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "INVALID_JSON" }, { status: 400 });
  }

  if (hasClientAuthorityFields(body)) {
    return NextResponse.json({ ok: false, error: "CLIENT_AUTHORITY_REJECTED" }, { status: 400 });
  }

  const artistProfileId =
    (typeof body.artistProfileId === "string" && body.artistProfileId.trim()) ||
    request.nextUrl.searchParams.get("artistProfileId")?.trim() ||
    "";
  if (!artistProfileId) {
    return NextResponse.json({ ok: false, error: "ARTIST_PROFILE_REQUIRED" }, { status: 400 });
  }

  const draftIdempotencyKey =
    typeof body.draftIdempotencyKey === "string" ? body.draftIdempotencyKey.trim() : "";
  if (!draftIdempotencyKey) {
    return NextResponse.json({ ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" }, { status: 400 });
  }

  const admin = await requireProfileAdmin(request, artistProfileId);
  if (!isProfileAdminContext(admin)) return admin;

  try {
    const result = await createSuccessorDraft(
      {
        originReleaseId,
        actorRef: admin.session.actorRef,
        artistProfileId: admin.profile.id,
        draftIdempotencyKey,
      },
      getPrisma()
    );
    return NextResponse.json({
      ok: true,
      idempotent: result.idempotent,
      value: sanitizeReleaseForClient(result.release as unknown as Record<string, unknown>),
    });
  } catch (e) {
    if (e instanceof DraftServiceError) {
      const status =
        e.code === "NOT_AUTHORIZED"
          ? 404
          : e.code === "IDEMPOTENCY_KEY_REQUIRED"
            ? 400
            : 409;
      return NextResponse.json({ ok: false, error: e.code }, { status });
    }
    console.error("[POST /api/releases/:id/versions]", e instanceof Error ? e.name : "error");
    return NextResponse.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}
