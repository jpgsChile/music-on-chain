import { NextRequest } from "next/server";
import { getTranslations, type Language } from "@/lib/i18n";
import { getLocaleFromCookie } from "@/lib/locale-server";
import { guardLocalPilotRequest, LOCAL_REFERENCE_RELEASE_ID } from "@/lib/domain/payments/pilot/localGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Local harness. It is not the public checkout and it does not start a purchase by itself. */
export async function GET(request: NextRequest) {
  const guard = guardLocalPilotRequest({
    enabled: process.env.MOC_PILOT_LOCAL_EVM,
    host: request.headers.get("host"),
  });
  const locale = await safeLocale();
  const copy = getTranslations(locale).purchase;
  if (!guard.ok) {
    return new Response(page(locale, copy.localHarnessDisabled, false), {
      status: guard.status,
      headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "private, no-store" },
    });
  }
  return new Response(page(locale, "", true), {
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

function page(locale: Language, blocked: string, enabled: boolean): string {
  const t = getTranslations(locale).purchase;
  const action = enabled
    ? `<button id="buy" type="button">${escapeHtml(t.localHarnessAction)}</button>`
    : `<p>${escapeHtml(blocked)}</p>`;
  return `<!doctype html>
<html lang="${locale}">
<head><meta charset="utf-8"><title>${escapeHtml(t.localHarnessTitle)}</title></head>
<body>
<main>
  <p>${escapeHtml(t.testnetBadge)}</p>
  <h1>${escapeHtml(t.localHarnessTitle)}</h1>
  <p>${escapeHtml(t.localHarnessBody)}</p>
  <p>${escapeHtml(t.notRealMoney)}</p>
  <p>${escapeHtml(t.localHarnessRights)}</p>
  ${action}
  <p id="status" role="status"></p>
  <p id="library"></p>
  <audio id="player" controls preload="none"></audio>
</main>
<script>
const buy = document.getElementById("buy");
if (buy) {
  buy.addEventListener("click", async () => {
    const status = document.getElementById("status");
    status.textContent = ${JSON.stringify(t.localHarnessWaiting)};
    const response = await fetch("/api/pilot/local-purchase", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        buyerActorRef: "moc:actor:pilot-local-fan",
        idempotencyKey: "browser-" + Date.now(),
        releaseId: ${JSON.stringify(LOCAL_REFERENCE_RELEASE_ID)}
      })
    });
    const body = await response.json();
    status.textContent = body.label || body.error || "";
    if (body.audio && body.audio.token) {
      const player = document.getElementById("player");
      const params = new URLSearchParams({
        token: body.audio.token,
        assetId: body.audio.assetId,
        actorRef: body.audio.actorRef
      });
      player.src = "/api/content/audio?" + params.toString();
      const library = await fetch("/api/pilot/library?actorRef=" + encodeURIComponent(body.audio.actorRef));
      const listed = await library.json();
      const shelf = document.getElementById("library");
      shelf.textContent = ${JSON.stringify(t.localHarnessLibrary)} + ": " + ((listed.items && listed.items.length) || 0);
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
