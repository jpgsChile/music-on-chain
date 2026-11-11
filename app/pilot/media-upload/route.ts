import { NextRequest } from "next/server";
import { getTranslations, type Language } from "@/lib/i18n";
import { getLocaleFromCookie } from "@/lib/locale-server";
import { guardMediaUploadHarness } from "@/lib/pilot/mediaUploadHarnessGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Temporary localhost-only harness for D6-G2 browser CORS verification.
 * Mirrors uploadDurableMedia (intent → PUT → complete). Not product UI.
 * Requires MOC_MEDIA_UPLOAD_HARNESS=1 and a local Host. Forbidden in production.
 */
export async function GET(request: NextRequest) {
  const locale = await safeLocale();
  const t = getTranslations(locale).mediaUploadHarness;
  const guard = guardMediaUploadHarness({
    enabled: process.env.MOC_MEDIA_UPLOAD_HARNESS,
    nodeEnv: process.env.NODE_ENV,
    host: request.headers.get("host"),
  });
  if (!guard.ok) {
    return new Response(page(locale, t, { enabled: false, blocked: t.disabled }), {
      status: guard.status,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
    });
  }
  return new Response(page(locale, t, { enabled: true, blocked: "" }), {
    status: 200,
    headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
  });
}

async function safeLocale(): Promise<Language> {
  try {
    return await getLocaleFromCookie();
  } catch {
    return "es";
  }
}

function page(
  locale: Language,
  t: ReturnType<typeof getTranslations>["mediaUploadHarness"],
  opts: { enabled: boolean; blocked: string },
): string {
  const body = opts.enabled
    ? `<label>${escapeHtml(t.profileLabel)} <input id="profileId" type="text" autocomplete="off" /></label>
  <label>${escapeHtml(t.fileLabel)} <input id="file" type="file" accept="image/*,audio/*" /></label>
  <button id="run" type="button">${escapeHtml(t.action)}</button>
  <pre id="status" role="status"></pre>`
    : `<p>${escapeHtml(opts.blocked)}</p>`;

  return `<!doctype html>
<html lang="${locale}">
<head><meta charset="utf-8"><title>${escapeHtml(t.title)}</title></head>
<body>
<main>
  <h1>${escapeHtml(t.title)}</h1>
  <p>${escapeHtml(t.body)}</p>
  ${body}
</main>
<script>
async function sha256HexOfFile(file) {
  const buf = await file.arrayBuffer();
  const digest = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const run = document.getElementById("run");
const status = document.getElementById("status");
if (run) {
  run.addEventListener("click", async () => {
    status.textContent = ${JSON.stringify(t.waiting)};
    try {
      const artistProfileId = document.getElementById("profileId").value.trim();
      const file = document.getElementById("file").files && document.getElementById("file").files[0];
      if (!artistProfileId || !file) {
        status.textContent = ${JSON.stringify(t.missingInput)};
        return;
      }
      const mediaKind = file.type.startsWith("image/") ? "COVER" : "PREVIEW";
      const sha256Hex = await sha256HexOfFile(file);
      const intentRes = await fetch("/api/media/upload/intent", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          artistProfileId,
          mediaKind,
          contentType: file.type || "application/octet-stream",
          sizeBytes: file.size,
          sha256Hex,
        }),
      });
      const intentJson = await intentRes.json().catch(() => null);
      if (!intentRes.ok || !intentJson || !intentJson.ok || !intentJson.grant) {
        throw new Error((intentJson && intentJson.error) || "MEDIA_INTENT_FAILED");
      }
      const transport = intentJson.grant.transport;
      if (transport.mode !== "presigned_put") throw new Error("MEDIA_TRANSPORT_UNSUPPORTED");
      const putHeaders = new Headers(transport.headers || {});
      const putRes = await fetch(transport.url, { method: "PUT", headers: putHeaders, body: file });
      if (!putRes.ok) throw new Error("MEDIA_PUT_FAILED status=" + putRes.status);
      const completeRes = await fetch("/api/media/upload/complete", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ artistProfileId, mediaAssetId: intentJson.mediaAssetId }),
      });
      const completeJson = await completeRes.json().catch(() => null);
      if (!completeRes.ok || !completeJson || !completeJson.ok) {
        throw new Error((completeJson && completeJson.error) || "MEDIA_COMPLETE_FAILED");
      }
      const sha = completeJson.verifiedSha256
        ? String(completeJson.verifiedSha256).slice(0, 12) + "…"
        : null;
      status.textContent = JSON.stringify({
        mediaAssetId: completeJson.mediaAssetId,
        uploadStatus: completeJson.uploadStatus,
        verifiedSha256: sha,
      }, null, 2);
    } catch (e) {
      status.textContent = String(e && e.message ? e.message : e);
    }
  });
}
</script>
</body>
</html>`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}
