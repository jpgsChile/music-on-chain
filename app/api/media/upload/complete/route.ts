import { NextRequest, NextResponse } from "next/server";
import { isProfileAdminContext, requireProfileAdmin } from "@/lib/auth/requireProfileAdmin";
import { isMediaDomainError } from "@/lib/domain/media/errors";
import { resolveMediaStoragePort } from "@/lib/domain/media/storageFactory";
import { completeMediaUpload } from "@/lib/domain/media/uploadService";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "INVALID_JSON" }, { status: 400 });
  }

  const artistProfileId =
    typeof body.artistProfileId === "string" ? body.artistProfileId.trim() : "";
  const mediaAssetId =
    typeof body.mediaAssetId === "string" ? body.mediaAssetId.trim() : "";
  if (!artistProfileId || !mediaAssetId) {
    return NextResponse.json(
      { ok: false, error: "ARTIST_PROFILE_AND_ASSET_REQUIRED" },
      { status: 400 },
    );
  }

  const admin = await requireProfileAdmin(request, artistProfileId);
  if (!isProfileAdminContext(admin)) {
    return admin;
  }

  try {
    const storage = resolveMediaStoragePort();
    const asset = await completeMediaUpload(
      {
        mediaAssetId,
        artistProfileId: admin.profile.id,
        actorRef: admin.session.actorRef,
      },
      storage,
    );

    return NextResponse.json({
      ok: true,
      mediaAssetId: asset.id,
      uploadStatus: asset.uploadStatus,
      verifiedSha256: asset.verifiedSha256,
      sizeBytes: asset.sizeBytes,
      mediaKind: asset.mediaKind,
    });
  } catch (e) {
    if (isMediaDomainError(e)) {
      return NextResponse.json({ ok: false, error: e.code, message: e.message }, { status: e.status });
    }
    console.error("[POST /api/media/upload/complete]", e instanceof Error ? e.name : "error");
    return NextResponse.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}
