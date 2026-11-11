import { NextRequest, NextResponse } from "next/server";
import { isProfileAdminContext, requireProfileAdmin } from "@/lib/auth/requireProfileAdmin";
import { getPrisma } from "@/lib/db";
import {
  DraftServiceError,
  getReleaseForProfile,
  updateDraftRelease,
} from "@/lib/domain/release/draftService";
import { hasClientAuthorityFields } from "@/lib/domain/release/clientAuthority";
import {
  assertSafePersistentMediaRefs,
  ReleaseHttpError,
  sanitizeReleaseForClient,
} from "@/lib/domain/release/releaseHttp";

type RouteCtx = { params: Promise<{ id: string }> };

function artistProfileIdFrom(request: NextRequest, body?: Record<string, unknown> | null): string {
  const q = request.nextUrl.searchParams.get("artistProfileId")?.trim();
  if (q) return q;
  if (body && typeof body.artistProfileId === "string") return body.artistProfileId.trim();
  return "";
}

/** Uniform 404 for missing or cross-profile (no existence leak). */
function notFound() {
  return NextResponse.json({ ok: false, error: "NOT_FOUND" }, { status: 404 });
}

export async function GET(request: NextRequest, ctx: RouteCtx) {
  const { id: releaseId } = await ctx.params;
  const artistProfileId = artistProfileIdFrom(request);
  if (!artistProfileId) {
    return NextResponse.json(
      { ok: false, error: "ARTIST_PROFILE_REQUIRED" },
      { status: 400 }
    );
  }

  const admin = await requireProfileAdmin(request, artistProfileId);
  if (!isProfileAdminContext(admin)) return admin;

  try {
    const release = await getReleaseForProfile(
      {
        releaseId,
        actorRef: admin.session.actorRef,
        artistProfileId: admin.profile.id,
      },
      getPrisma()
    );
    if (!release) return notFound();
    return NextResponse.json({
      ok: true,
      value: sanitizeReleaseForClient(release as unknown as Record<string, unknown>),
    });
  } catch (e) {
    console.error("[GET /api/releases/:id]", e instanceof Error ? e.name : "error");
    return NextResponse.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest, ctx: RouteCtx) {
  const { id: releaseId } = await ctx.params;
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "INVALID_JSON" }, { status: 400 });
  }

  const artistProfileId = artistProfileIdFrom(request, body);
  if (!artistProfileId) {
    return NextResponse.json(
      { ok: false, error: "ARTIST_PROFILE_REQUIRED" },
      { status: 400 }
    );
  }

  const admin = await requireProfileAdmin(request, artistProfileId);
  if (!isProfileAdminContext(admin)) return admin;

  if (hasClientAuthorityFields(body)) {
    return NextResponse.json(
      { ok: false, error: "CLIENT_AUTHORITY_REJECTED" },
      { status: 400 }
    );
  }

  try {
    assertSafePersistentMediaRefs(body);

    const existing = await getReleaseForProfile(
      {
        releaseId,
        actorRef: admin.session.actorRef,
        artistProfileId: admin.profile.id,
      },
      getPrisma()
    );
    if (!existing) return notFound();

    if (existing.status === "PUBLISHED") {
      return NextResponse.json(
        { ok: false, error: "PUBLISHED_IMMUTABLE" },
        { status: 409 }
      );
    }
    if (existing.status !== "DRAFT") {
      return NextResponse.json({ ok: false, error: "NOT_DRAFT" }, { status: 409 });
    }

    const tracks = Array.isArray(body.tracks)
      ? (body.tracks as Record<string, unknown>[]).map((t, index) => ({
          title: String(t.title ?? "").trim() || "Track",
          version: String(t.version ?? ""),
          durationSec:
            typeof t.durationSec === "number"
              ? t.durationSec
              : t.durationSec == null
                ? null
                : Number(t.durationSec) || null,
          explicit: Boolean(t.explicit),
          lyrics: String(t.lyrics ?? ""),
          position: typeof t.position === "number" ? t.position : index,
          masterMediaAssetId:
            typeof t.masterMediaAssetId === "string" ? t.masterMediaAssetId : null,
          previewMediaAssetId:
            typeof t.previewMediaAssetId === "string" ? t.previewMediaAssetId : null,
        }))
      : undefined;

    const updated = await updateDraftRelease(
      {
        releaseId,
        actorRef: admin.session.actorRef,
        artistProfileId: admin.profile.id,
        title: typeof body.title === "string" ? body.title : undefined,
        description: typeof body.description === "string" ? body.description : undefined,
        coverMediaAssetId:
          body.coverMediaAssetId === null
            ? null
            : typeof body.coverMediaAssetId === "string"
              ? body.coverMediaAssetId
              : undefined,
        tracks,
      },
      getPrisma()
    );

    return NextResponse.json({
      ok: true,
      value: sanitizeReleaseForClient(updated as unknown as Record<string, unknown>),
    });
  } catch (e) {
    if (e instanceof ReleaseHttpError) {
      return NextResponse.json({ ok: false, error: e.code }, { status: e.status });
    }
    if (e instanceof DraftServiceError) {
      if (e.code === "NOT_DRAFT") {
        return NextResponse.json({ ok: false, error: "PUBLISHED_IMMUTABLE" }, { status: 409 });
      }
      if (e.code === "NOT_AUTHORIZED") return notFound();
      const status =
        e.code === "MEDIA_CROSS_PROFILE" || e.code === "MEDIA_NOT_FOUND" ? 403 : 400;
      return NextResponse.json({ ok: false, error: e.code }, { status });
    }
    console.error("[PATCH /api/releases/:id]", e instanceof Error ? e.name : "error");
    return NextResponse.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}
