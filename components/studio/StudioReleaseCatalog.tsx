"use client";

/**
 * Shared Studio release catalog list — same data path as /dashboard/music.
 * Used by production music page and the DEV-only synthetic harness entrypoint.
 * Does not include CLEAVER ArtistTrackConfig or static artist fixtures.
 */

import { useEffect, useState } from "react";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";
import { useStudioIdentity } from "@/lib/identity/StudioIdentity";
import { useArtistProfile } from "@/lib/artist-profile/useArtistProfile";
import {
  fetchStudioReleases,
  type StudioReleaseRow,
} from "@/lib/release/fetchStudioReleases";
import {
  StudioEmptyState,
  StudioLoading,
  StudioSuccess,
} from "@/components/studio/StudioStates";

export type StudioReleaseCatalogProps = {
  /** When true, omit product CTAs that deep-link into Privy-gated dashboard flows. */
  harnessMode?: boolean;
};

export function StudioReleaseCatalog({
  harnessMode = false,
}: StudioReleaseCatalogProps) {
  const locale = useLocale();
  const t = getTranslations(locale).studio.music;
  const { actorRef, walletAddress } = useStudioIdentity();
  const wallet = walletAddress ?? "";
  const { profile, loading: profileLoading } = useArtistProfile(wallet, actorRef);
  const [releases, setReleases] = useState<StudioReleaseRow[] | null>(null);
  const [fetchError, setFetchError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    if (!profile?.id) {
      setReleases([]);
      setFetchError(null);
      return;
    }
    void fetchStudioReleases(profile.id).then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setReleases([]);
        setFetchError(result.error);
        return;
      }
      setFetchError(null);
      setReleases(result.value);
    });
    return () => {
      cancelled = true;
    };
  }, [profile?.id]);

  if (profileLoading || releases == null) {
    return (
      <div data-testid="studio-music-loading">
        <StudioLoading label={t.loading} />
      </div>
    );
  }

  if (fetchError) {
    return (
      <div data-testid="studio-music-error" className="text-sm text-foreground/60">
        {fetchError}
      </div>
    );
  }

  if (!profile?.id) {
    return (
      <div data-testid="studio-music-empty">
        <StudioEmptyState
          title={t.emptyTitle}
          description={t.needProfileDesc}
          ctaLabel={harnessMode ? undefined : t.needProfileCta}
          ctaHref={harnessMode ? undefined : "/dashboard/profile"}
        />
      </div>
    );
  }

  if (releases.length === 0) {
    return (
      <div data-testid="studio-music-empty">
        <StudioEmptyState
          title={t.emptyTitle}
          description={t.emptyDesc}
          ctaLabel={harnessMode ? undefined : t.emptyCta}
          ctaHref={harnessMode ? undefined : "/dashboard/release"}
        />
      </div>
    );
  }

  const draftCount = releases.filter((r) => r.status === "DRAFT").length;
  const publishedCount = releases.filter((r) => r.status === "PUBLISHED").length;

  return (
    <div className="mb-6 space-y-3" data-testid="studio-music-list">
      <StudioSuccess title={t.successTitle} description={t.manageHint} />
      <p className="text-xs text-foreground/50">
        {t.draftCountLabel}: {draftCount} · {t.publishedCountLabel}: {publishedCount}
      </p>
      <ul className="space-y-2">
        {releases.map((row) => (
          <li
            key={row.id}
            data-testid="studio-release-item"
            data-release-id={row.id}
            className="flex items-center justify-between rounded-lg border border-border px-3 py-2 text-sm"
          >
            <span
              data-testid="studio-release-title"
              className="truncate text-foreground"
            >
              {row.title}
            </span>
            <span
              data-testid="studio-release-id"
              className="sr-only"
            >
              {row.id}
            </span>
            <span className="text-xs uppercase tracking-wide text-foreground/45">
              {row.status === "PUBLISHED" ? t.statusPublished : t.statusDraft}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
