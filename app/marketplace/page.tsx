import MarketplaceCatalog from "@/components/MarketplaceCatalog";
import { getLocaleFromCookie } from "@/lib/locale-server";

export const dynamic = "force-dynamic";

export default async function MarketplacePage() {
  const locale = await getLocaleFromCookie();

  return (
    <main className="min-h-screen">
      <MarketplaceCatalog locale={locale} standalone />
    </main>
  );
}
