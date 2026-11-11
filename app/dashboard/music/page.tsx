"use client";

import { useMemo } from "react";
import Link from "next/link";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";
import { useStudioIdentity } from "@/lib/identity/StudioIdentity";
import { useArtistProfile } from "@/lib/artist-profile/useArtistProfile";
import { getArtistByWallet } from "@/data/artists";
import type { Artist } from "@/data/artists";
import ArtistTrackConfig from "@/components/ArtistTrackConfig";
import { StudioReleaseCatalog } from "@/components/studio/StudioReleaseCatalog";
import {
  StudioPageHeader,
  StudioProgress,
} from "@/components/studio/StudioStates";

export default function StudioMusicPage() {
  const locale = useLocale();
  const t = getTranslations(locale).studio.music;
  const dash = getTranslations(locale).dashboard;
  const { actorRef, walletAddress } = useStudioIdentity();
  const wallet = walletAddress ?? "";
  const { profile, loading: profileLoading } = useArtistProfile(wallet, actorRef);

  const artist = useMemo((): Artist => {
    const known = wallet ? getArtistByWallet(wallet) : undefined;
    if (known) return known;
    return {
      slug: wallet ? `wallet-${wallet.slice(2, 10).toLowerCase()}` : `actor-${actorRef.slice(-8)}`,
      name: dash.declaracionObras,
      description: "",
      logoUrl: "",
      coverUrl: "",
      wallet: wallet,
      tracks: [],
    };
  }, [wallet, actorRef, dash.declaracionObras]);

  // Progress hint remains product UX; catalog data comes solely from StudioReleaseCatalog.
  const progressCurrent = Math.min(artist.tracks?.length ?? 0, 5);

  return (
    <div>
      <StudioPageHeader eyebrow={t.eyebrow} title={t.title} subtitle={t.subtitle} />
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <StudioProgress
          label={t.manageHint}
          current={profileLoading ? 0 : progressCurrent}
          total={5}
        />
        <Link
          href="/dashboard/release"
          className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-background hover:bg-accent-hover"
        >
          {t.ctaRelease}
        </Link>
      </div>

      <StudioReleaseCatalog />

      {!profileLoading && profile?.id ? (
        <div className="mt-6">
          <ArtistTrackConfig artist={artist} />
        </div>
      ) : null}
    </div>
  );
}
