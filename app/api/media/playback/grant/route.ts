import { NextRequest, NextResponse } from "next/server";
import { isProfileAdminContext, requireProfileAdmin } from "@/lib/auth/requireProfileAdmin";
import { issuePreviewReadGrant } from "@/lib/domain/media/accessService";
import { isMediaDomainError } from "@/lib/domain/media/errors";
import { assertMediaPlaybackRateLimit } from "@/lib/domain/media/playbackRateLimit";
import { resolveMediaStoragePort } from "@/lib/domain/media/storageFactory";

const NO_STORE = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
} as const;

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json(
      { ok: false, error: "INVALID_JSON" },
      { status: 400, headers: NO_STORE },
    );
  }

  const artistProfileId =
    typeof body.artistProfileId === "string" ? body.artistProfileId.trim() : "";
  const mediaAssetId =
    typeof body.mediaAssetId === "string" ? body.mediaAssetId.trim() : "";
  if (!artistProfileId || !mediaAssetId) {
    return NextResponse.json(
      { ok: false, error: "INVALID_INPUT" },
      { status: 400, headers: NO_STORE },
    );
  }

  // Reject client-supplied storageKey / actorRef / wallet / slug as authorization inputs.
  if (
    "storageKey" in body ||
    "objectKey" in body ||
    "actorRef" in body ||
    "wallet" in body ||
    "slug" in body
  ) {
    return NextResponse.json(
      { ok: false, error: "INVALID_INPUT" },
      { status: 400, headers: NO_STORE },
    );
  }

  const admin = await requireProfileAdmin(request, artistProfileId);
  if (!isProfileAdminContext(admin)) {
    const res = admin;
    res.headers.set("Cache-Control", NO_STORE["Cache-Control"]);
    res.headers.set("Referrer-Policy", NO_STORE["Referrer-Policy"]);
    return res;
  }

  try {
    assertMediaPlaybackRateLimit(admin.session.actorRef);
  } catch {
    return NextResponse.json(
      { ok: false, error: "RATE_LIMITED" },
      { status: 429, headers: NO_STORE },
    );
  }

  try {
    const storage = resolveMediaStoragePort();
    const grant = await issuePreviewReadGrant({
      authorizedArtistProfileId: admin.profile.id,
      mediaAssetId,
      storage,
    });

    return NextResponse.json(
      {
        ok: true,
        url: grant.url,
        expiresAt: grant.expiresAt,
        contentType: grant.contentType,
      },
      { status: 200, headers: NO_STORE },
    );
  } catch (e) {
    if (isMediaDomainError(e)) {
      return NextResponse.json(
        { ok: false, error: e.code },
        { status: e.status, headers: NO_STORE },
      );
    }
    console.error("[POST /api/media/playback/grant]", e instanceof Error ? e.name : "error");
    return NextResponse.json(
      { ok: false, error: "INTERNAL" },
      { status: 500, headers: NO_STORE },
    );
  }
}
