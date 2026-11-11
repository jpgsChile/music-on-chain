import { NextRequest, NextResponse } from "next/server";
import { isProfileAdminContext, requireProfileAdmin } from "@/lib/auth/requireProfileAdmin";
import { isMediaDomainError } from "@/lib/domain/media/errors";
import { resolveMediaStoragePort } from "@/lib/domain/media/storageFactory";
import { createMediaUploadIntent } from "@/lib/domain/media/uploadService";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  if (!body || typeof body !== "object") {
    return NextResponse.json({ ok: false, error: "INVALID_JSON" }, { status: 400 });
  }

  const artistProfileId =
    typeof body.artistProfileId === "string" ? body.artistProfileId.trim() : "";
  if (!artistProfileId) {
    return NextResponse.json({ ok: false, error: "ARTIST_PROFILE_REQUIRED" }, { status: 400 });
  }

  const admin = await requireProfileAdmin(request, artistProfileId);
  if (!isProfileAdminContext(admin)) {
    return admin;
  }

  try {
    const storage = resolveMediaStoragePort();
    const result = await createMediaUploadIntent({
      artistProfileId: admin.profile.id,
      actorRef: admin.session.actorRef,
      mediaKind: String(body.mediaKind ?? ""),
      contentType: String(body.contentType ?? ""),
      sizeBytes: Number(body.sizeBytes),
      sha256Hex: String(body.sha256Hex ?? ""),
      idempotencyKey:
        typeof body.idempotencyKey === "string" ? body.idempotencyKey : null,
    }, storage);

    return NextResponse.json({
      ok: true,
      mediaAssetId: result.asset.id,
      uploadStatus: result.asset.uploadStatus,
      grant: {
        objectKey: result.grant.objectKey,
        expiresAt: result.grant.expiresAt,
        transport: result.grant.transport,
      },
    });
  } catch (e) {
    if (isMediaDomainError(e)) {
      return NextResponse.json({ ok: false, error: e.code, message: e.message }, { status: e.status });
    }
    console.error("[POST /api/media/upload/intent]", e instanceof Error ? e.name : "error");
    return NextResponse.json({ ok: false, error: "INTERNAL" }, { status: 500 });
  }
}
