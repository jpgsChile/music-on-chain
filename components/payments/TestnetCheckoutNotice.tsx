"use client";

import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";

export default function TestnetCheckoutNotice() {
  const locale = useLocale();
  const t = getTranslations(locale).purchase;
  return (
    <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 p-4 space-y-1" role="status">
      <p className="text-xs font-semibold uppercase tracking-wide text-amber-200">{t.testnetBadge}</p>
      <p className="text-sm text-foreground">{t.testUsdcBadge}</p>
      <p className="text-sm text-foreground">{t.notRealMoney}</p>
      <p className="text-sm text-foreground/80">{t.checkoutUnavailable}</p>
    </div>
  );
}
