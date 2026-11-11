import { NextRequest, NextResponse } from "next/server";
import { isProfileAdminContext, requireProfileAdmin } from "@/lib/auth/requireProfileAdmin";
import { getPrisma } from "@/lib/db";
import {
  createDraftRelease,
  DraftServiceError,
  listReleasesForProfile,
} from "@/lib/domain/release/draftService";
import { hasClientAuthorityFields } from "@/lib/domain/release/clientAuthority";
import {
  assertSafePersistentMediaRefs,
  ReleaseHttpError,
  sanitizeReleaseForClient,
} from "@/lib/domain/release/releaseHttp";
import type { ReleaseCollaborator, ReleaseType } from "@/types/upload";

function idempotencyKeyFrom(request: NextRequest, body: Record<string, unknown>): string | null {
  const header = request.headers.get("idempotency-key")?.trim();
  if (header) return header;
  if (typeof body.draftIdempotencyKey === "string" && body.draftIdempotencyKey.trim()) {
    return body.draftIdempotencyKey.trim();
  }
  if (typeof body.idempotencyKey === "string" && body.idempotencyKey.trim()) {
    return body.idempotencyKey.trim();
  }
  return null;
}

export async function GET(request: NextRequest) {
  const artistProfileId = request.nextUrl.searchParams.get("artistProfileId")?.trim() ?? "";
  if (!artistProfileId) {
    return NextResponse.json(
      { ok: false, error: "ARTIST_PROFILE_REQUIRED" },
      { status: 400 }
    );
  }

  const admin = await requireProfileAdmin(request, artistProfileId);
  if (!isProfileAdminContext(admin)) return admin;

  try {
    const releases = await listReleasesForProfile(
      {
        actorRef: admin.session.actorRef,
        artistProfileId: admin.profile.id,
      },
      getPrisma()
    );
    return NextResponse.json({
      ok: true,
      value: releases.map((r) => sanitizeReleaseForClient(r as unknown as Record<string, unknown>)),
    });
  } catch (e) {
    console.error("[GET /api/releases]", e instanceof Error ? e.name : "error");
    return NextResponse.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "INVALID_JSON" }, { status: 400 });
  }

  const artistProfileId =
    typeof body.artistProfileId === "string" ? body.artistProfileId.trim() : "";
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

    const draftIdempotencyKey = idempotencyKeyFrom(request, body);
    if (!draftIdempotencyKey) {
      return NextResponse.json(
        { ok: false, error: "IDEMPOTENCY_KEY_REQUIRED" },
        { status: 400 }
      );
    }

    const soloCreator = Boolean(body.soloCreator ?? true);
    const collaborators = Array.isArray(body.collaborators)
      ? (body.collaborators as ReleaseCollaborator[])
      : [];
    const primaryDisplayName =
      typeof body.primaryDisplayName === "string" ? body.primaryDisplayName.trim() : "Artist";

    const participations = soloCreator
      ? [
          {
            displayName: primaryDisplayName || "Artist",
            email: null as string | null,
            actorRef: admin.session.actorRef,
            role: "composer",
            revenueSharePercent: 100,
            revenueShareBps: 10_000,
          },
        ]
      : collaborators.map((c) => ({
          displayName: String(c.name ?? "").trim() || "Collaborator",
          email: String(c.email ?? "").trim() || null,
          actorRef: c.actorRef?.trim() || null,
          role: String(c.role ?? "composer"),
          revenueSharePercent: Number(c.percentage) || 0,
          revenueShareBps: null as number | null,
        }));

    const tracks = Array.isArray(body.tracks) ? body.tracks : [];
    const { release, idempotent } = await createDraftRelease(
      {
        actorRef: admin.session.actorRef,
        artistProfileId: admin.profile.id,
        draftIdempotencyKey,
        title: String(body.title ?? "").trim(),
        releaseType: String(body.releaseType ?? "SINGLE") as ReleaseType,
        language: String(body.language ?? ""),
        primaryGenre: String(body.primaryGenre ?? ""),
        secondaryGenre: String(body.secondaryGenre ?? ""),
        description: String(body.description ?? ""),
        soloCreator,
        coverMediaAssetId:
          typeof body.coverMediaAssetId === "string" ? body.coverMediaAssetId : null,
        tracks: tracks.map((t: Record<string, unknown>, index: number) => ({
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
        })),
        participations,
      },
      getPrisma()
    );

    // DRAFT-first: never set publishedAt; never auto-publish; no commercial unlock.
    return NextResponse.json({
      ok: true,
      idempotent,
      value: sanitizeReleaseForClient(release as unknown as Record<string, unknown>),
    });
  } catch (e) {
    if (e instanceof ReleaseHttpError) {
      return NextResponse.json({ ok: false, error: e.code }, { status: e.status });
    }
    if (e instanceof DraftServiceError) {
      const status =
        e.code === "MEDIA_CROSS_PROFILE" || e.code === "MEDIA_NOT_FOUND"
          ? 403
          : e.code === "IDEMPOTENCY_CONFLICT"
            ? 409
            : 400;
      return NextResponse.json({ ok: false, error: e.code }, { status });
    }
    console.error("[POST /api/releases]", e instanceof Error ? e.name : "error");
    return NextResponse.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}
