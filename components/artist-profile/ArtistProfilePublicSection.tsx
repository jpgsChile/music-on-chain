"use client";

import { useArtistProfilePublic } from "@/lib/artist-profile/useArtistProfile";
import ArtistSocials from "@/components/ArtistSocials";
import SafeArtistImage from "@/components/artist/SafeArtistImage";

interface ArtistProfilePublicSectionProps {
  artistWallet: string;
}

/**
 * Public profile block for artist pages (Fan view).
 * Fetches the published public projection only.
 */
export default function ArtistProfilePublicSection({
  artistWallet,
}: ArtistProfilePublicSectionProps) {
  const { profile, loading } = useArtistProfilePublic(artistWallet);
  if (loading || !profile) return null;
  return (
    <section className="rounded-xl border border-border overflow-hidden bg-border/5">
      {profile.banner ? (
        <div className="relative aspect-[21/9] max-h-[140px] bg-border">
          <SafeArtistImage src={profile.banner} alt="" fill className="object-cover" sizes="640px" />
        </div>
      ) : null}
      <div className="p-4 flex gap-3 items-start">
        <div className="relative h-12 w-12 shrink-0 overflow-hidden rounded-full bg-border">
          <SafeArtistImage src={profile.image} alt="" fill className="object-cover" sizes="48px" />
        </div>
        <div className="min-w-0 space-y-1">
          <p className="font-medium text-foreground truncate">{profile.name}</p>
          {profile.bio ? (
            <p className="text-sm text-foreground/70 line-clamp-3 whitespace-pre-wrap">{profile.bio}</p>
          ) : null}
          <ArtistSocials socials={profile.links} className="pt-1" />
        </div>
      </div>
    </section>
  );
}
