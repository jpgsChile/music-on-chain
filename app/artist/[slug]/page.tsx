import Link from "next/link";
import { notFound } from "next/navigation";
import ArtistHeader from "@/components/ArtistHeader";
import TrackList from "@/components/TrackList";
import CrowdfundingCard from "@/components/CrowdfundingCard";
import ArtistEventsSection from "@/components/tickets/ArtistEventsSection";
import ArtistNFTSection from "@/components/ArtistNFTSection";
import { getPublicArtistBySlug } from "@/lib/artist-profile/publicCatalog";
import { getTranslations } from "@/lib/i18n";
import { getLocaleFromCookie } from "@/lib/locale-server";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default async function ArtistPage({ params }: PageProps) {
  const locale = await getLocaleFromCookie();
  const t = getTranslations(locale);
  const { slug } = await params;
  const page = await getPublicArtistBySlug(slug);
  if (!page) notFound();

  const { profile, commercial } = page;
  const artistWalletOverride =
    commercial?.slug === "cleaver"
      ? (process.env.NEXT_PUBLIC_CLEAVER_WALLET ?? "").trim()
      : undefined;
  const worksCount = commercial?.tracks.length ?? 0;

  return (
    <div className="min-h-screen">
      <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8">
        <Link
          href="/#marketplace"
          className="text-sm text-foreground/60 hover:text-foreground mb-6 inline-block"
        >
          {t.artistPage.backToMarketplace}
        </Link>
        <ArtistHeader artist={profile} lang={locale} />
        <p className="mt-2 text-sm text-foreground/50">
          {t.artistPage.worksCount.replace("{{count}}", String(worksCount))}
        </p>
        <div className="mt-8 space-y-10">
          {commercial ? (
            <>
              <TrackList
                artist={commercial}
                artistWalletOverride={artistWalletOverride || undefined}
              />
              {commercial.crowdfunding && (
                <section>
                  <h2 className="text-lg font-semibold text-foreground mb-4">{t.crowdfunding.title}</h2>
                  <CrowdfundingCard
                    artist={commercial}
                    campaign={commercial.crowdfunding}
                    artistWalletOverride={artistWalletOverride || undefined}
                  />
                </section>
              )}
              <ArtistEventsSection
                artist={commercial}
                artistWalletOverride={artistWalletOverride || undefined}
              />
              {commercial.nfts && commercial.nfts.length > 0 && (
                <section>
                  <ArtistNFTSection artist={commercial} nfts={commercial.nfts} />
                </section>
              )}
            </>
          ) : (
            <p className="text-sm text-foreground/60">{t.artists.noTracks}</p>
          )}
        </div>
      </div>
    </div>
  );
}
