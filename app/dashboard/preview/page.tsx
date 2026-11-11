"use client";

import { useState } from "react";
import { PreviewPlayer } from "@/components/studio/PreviewPlayer";
import { StudioPageHeader } from "@/components/studio/StudioStates";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";

/**
 * Authenticated Artist Studio surface for D6-G3 PREVIEW playback.
 * Does not alter the publish wizard (G4). Asset ids are entered explicitly until G4 wires READY media.
 */
export default function StudioPreviewPage() {
  const locale = useLocale();
  const t = getTranslations(locale).studio.preview;
  const [profileId, setProfileId] = useState("");
  const [mediaAssetId, setMediaAssetId] = useState("");

  return (
    <div>
      <StudioPageHeader eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
      <div className="mx-auto max-w-lg space-y-4 rounded-xl border border-border bg-background/60 p-4">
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
        {profileId.trim() && mediaAssetId.trim() ? (
          <PreviewPlayer
            artistProfileId={profileId.trim()}
            mediaAssetId={mediaAssetId.trim()}
          />
        ) : (
          <p className="text-sm text-foreground/60">{t.hint}</p>
        )}
      </div>
    </div>
  );
}
