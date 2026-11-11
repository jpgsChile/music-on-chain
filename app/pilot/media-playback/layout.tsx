import { headers } from "next/headers";
import { getTranslations, type Language } from "@/lib/i18n";
import { getLocaleFromCookie } from "@/lib/locale-server";
import { guardMediaPlaybackHarness } from "@/lib/pilot/mediaPlaybackHarnessGuard";

export const dynamic = "force-dynamic";

export default async function MediaPlaybackHarnessLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const h = await headers();
  const guard = guardMediaPlaybackHarness({
    enabled: process.env.MOC_MEDIA_PLAYBACK_HARNESS,
    nodeEnv: process.env.NODE_ENV,
    host: h.get("host"),
  });
  const locale = await safeLocale();
  const t = getTranslations(locale).mediaPlaybackHarness;

  if (!guard.ok) {
    return (
      <main className="mx-auto max-w-lg space-y-4 p-6">
        <h1 className="text-2xl font-semibold">{t.title}</h1>
        <p className="text-sm text-foreground/60">{t.disabled}</p>
      </main>
    );
  }

  return children;
}

async function safeLocale(): Promise<Language> {
  try {
    return await getLocaleFromCookie();
  } catch {
    return "es";
  }
}
