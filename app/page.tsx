import HeroBanner from "@/components/HeroBanner";
import MarketplaceCatalog from "@/components/MarketplaceCatalog";
import ProductHierarchy from "@/components/ProductHierarchy";
import { getLocaleFromCookie } from "@/lib/locale-server";

export const dynamic = "force-dynamic";

export default async function Home() {
  const locale = await getLocaleFromCookie();

  return (
    <main className="min-h-screen">
      <HeroBanner lang={locale} />
      <MarketplaceCatalog locale={locale} />
      <ProductHierarchy />
    </main>
  );
}
