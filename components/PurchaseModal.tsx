"use client";

import { Track } from "@/types";
import { calculatePurchaseBreakdown, formatUSDC } from "@/lib/purchase";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";
import { useEffect } from "react";
import TestnetCheckoutNotice from "@/components/payments/TestnetCheckoutNotice";

interface PurchaseModalProps {
  track: Track;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (txHash: string) => void;
}

/**
 * Public checkout is closed. A native transfer is not a USDC purchase,
 * and this modal does not grant content access.
 */
export default function PurchaseModal({
  track,
  isOpen,
  onClose,
}: PurchaseModalProps) {
  const locale = useLocale();
  const t = getTranslations(locale);
  const breakdown = calculatePurchaseBreakdown(track);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-background border border-border rounded-lg max-w-md w-full max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="border-b border-border p-6">
          <p className="text-xs uppercase tracking-wide text-foreground/50 mb-1">{t.purchase.testnetBadge}</p>
          <h2 className="text-xl font-bold text-foreground">{t.purchase.confirm}</h2>
          <p className="text-foreground/70 mt-1">
            {t.purchase.buying} <span className="text-foreground">{track.title}</span>
          </p>
        </div>
        <div className="p-6 space-y-5">
          <div className="rounded-lg border border-border bg-border/20 p-4 flex items-center justify-between">
            <span className="text-sm text-foreground/70">{t.general.usdc}</span>
            <span className="text-2xl font-semibold text-foreground tabular-nums">
              ${formatUSDC(breakdown.trackPrice)}
            </span>
          </div>
          <TestnetCheckoutNotice />
          <p className="text-xs text-foreground/60">{t.purchase.quoteOnly}</p>
        </div>
        <div className="border-t border-border p-6 flex gap-3 justify-end">
          <button
            onClick={onClose}
            className="px-5 py-2 border border-border rounded-lg hover:bg-border/50 transition-colors"
          >
            {t.purchase.cancel}
          </button>
          <button
            type="button"
            disabled
            className="px-5 py-2 bg-accent text-background rounded-lg disabled:opacity-50 font-semibold"
          >
            {t.purchase.checkoutUnavailable}
          </button>
        </div>
      </div>
    </div>
  );
}
