"use client";

import { useMemo, useState } from "react";
import { PreviewPlayer } from "@/components/studio/PreviewPlayer";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";

/**
 * DEV harness for D6-G3 PREVIEW playback.
 * Server layout/route gate is enforced by companion route.ts GET when used;
 * this page is also behind the same env flag via middleware-free client check banner.
 * Production builds should not enable MOC_MEDIA_PLAYBACK_HARNESS.
 */
export default function MediaPlaybackHarnessPage() {
  const locale = useLocale();
  const t = getTranslations(locale).mediaPlaybackHarness;
  const [profileId, setProfileId] = useState("");
  const [mediaAssetId, setMediaAssetId] = useState("");
  const ready = useMemo(
    () => profileId.trim().length > 0 && mediaAssetId.trim().length > 0,
    [profileId, mediaAssetId],
  );

  return (
    <main className="mx-auto max-w-lg space-y-6 p-6">
      <h1 className="text-2xl font-semibold">{t.title}</h1>
      <p className="text-sm text-foreground/60">{t.body}</p>
      <label className="block space-y-1 text-sm">
        <span>{t.profileLabel}</span>
        <input
          className="w-full rounded border border-border bg-background px-3 py-2"
          value={profileId}
          onChange={(e) => setProfileId(e.target.value)}
          autoComplete="off"
        />
      </label>
      <label className="block space-y-1 text-sm">
        <span>{t.assetLabel}</span>
        <input
          className="w-full rounded border border-border bg-background px-3 py-2"
          value={mediaAssetId}
          onChange={(e) => setMediaAssetId(e.target.value)}
          autoComplete="off"
        />
      </label>
      {ready ? (
        <PreviewPlayer
          artistProfileId={profileId.trim()}
          mediaAssetId={mediaAssetId.trim()}
        />
      ) : (
        <p className="text-sm text-foreground/60">{t.missingInput}</p>
      )}
    </main>
  );
}
