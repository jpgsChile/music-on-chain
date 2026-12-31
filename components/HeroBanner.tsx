import Link from "next/link";
import { getTranslations, type Language } from "@/lib/i18n";

export default function HeroBanner({ lang = "es" }: { lang?: Language }) {
  const t = getTranslations(lang);

  return (
    <section className="border-b border-border bg-gradient-to-b from-accent/10 to-background">
      <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6 sm:py-14 lg:px-8">
        <p className="text-sm text-accent">{t.hero.eyebrow}</p>
        <h1 className="mt-3 max-w-3xl text-3xl font-semibold tracking-tight text-foreground sm:text-5xl">
          {t.hero.title}
        </h1>
        <p className="mt-4 max-w-xl text-base leading-relaxed text-foreground/70">
          {t.hero.subtitle}
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-3">
          <Link
            href="/marketplace"
            className="inline-flex min-h-11 items-center justify-center rounded-lg bg-accent px-5 py-2.5 font-medium text-background hover:bg-accent-hover focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {t.hero.ctaMarketplace}
          </Link>
          <Link
            href="/dashboard/support"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-5 py-2.5 font-medium hover:border-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {t.nav.supportMusic}
          </Link>
          <Link
            href="/dashboard"
            className="inline-flex min-h-11 items-center justify-center rounded-lg border border-border px-5 py-2.5 font-medium hover:border-accent/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
          >
            {t.nav.artistStudio}
          </Link>
        </div>
      </div>
    </section>
  );
}
