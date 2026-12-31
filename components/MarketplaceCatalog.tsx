import Link from "next/link";
import ArtistCard from "@/components/ArtistCard";
import { listPublicCatalog } from "@/lib/artist-profile/publicCatalog";
import { getTranslations, type Language } from "@/lib/i18n";

export default async function MarketplaceCatalog({
  locale,
  standalone = false,
}: {
  locale: Language;
  standalone?: boolean;
}) {
  const t = getTranslations(locale);
  const artists = await listPublicCatalog();
  const Heading = standalone ? "h1" : "h2";

  return (
    <section
      id="marketplace"
      className="px-4 py-8 scroll-mt-20 sm:px-6 sm:py-10 lg:px-8"
    >
      <div className="max-w-6xl mx-auto">
        <p className="text-xs uppercase tracking-[0.18em] text-foreground/45 mb-2">
          {t.marketplace.eyebrow}
        </p>
        <Heading className="mb-2 text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
          {t.marketplace.title}
        </Heading>
        <p className="text-foreground/60 mb-2 max-w-2xl">{t.marketplace.subtitle}</p>
        <p className="text-sm text-foreground/45 mb-6">
          {t.marketplace.countLabel.replace("{{count}}", String(artists.length))}
        </p>
        {artists.length === 0 ? (
          <div className="border border-border rounded-xl p-8 text-center max-w-lg">
            <p className="font-semibold text-foreground">{t.marketplace.empty}</p>
            <Link
              href="/dashboard/channel"
              className="inline-flex mt-4 px-5 py-2.5 rounded-lg bg-accent text-background font-medium hover:bg-accent-hover"
            >
              {t.nav.artistStudio}
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {artists.map((artist) => (
              <ArtistCard key={artist.slug} artist={artist} lang={locale} />
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
