"use client";

import { useState, useCallback } from "react";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";
import { appChain } from "@/lib/wagmi";
import { assessUsdcDepositPolicy } from "@/lib/auth/usdcDepositPolicy";

function truncateAddress(address: string): string {
  if (!address || address.length < 10) return address;
  return `${address.slice(0, 6)}...${address.slice(-4)}`;
}

function addressToColor(address: string): string {
  if (!address) return "#22d3ee";
  const hex = address.replace(/^0x/, "").replace(/[^0-9a-fA-F]/g, "0").slice(-6);
  return `#${hex.padStart(6, "0").slice(0, 6)}`;
}

function addressToShortId(address: string): string {
  if (!address || address.length < 4) return "----";
  return address.slice(-4);
}

interface FanWalletCardProps {
  address: string;
}

export default function FanWalletCard({ address }: FanWalletCardProps) {
  const locale = useLocale();
  const t = getTranslations(locale);
  const [copied, setCopied] = useState(false);
  const [advancedOpen, setAdvancedOpen] = useState(false);

  const depositPolicy = assessUsdcDepositPolicy(appChain.id);
  const environmentLabel =
    locale === "en" ? depositPolicy.environmentLabelEn : depositPolicy.environmentLabelEs;

  const copyAddress = useCallback(() => {
    if (!address) return;
    navigator.clipboard.writeText(address);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }, [address]);

  if (!address) return null;

  const shortId = addressToShortId(address);
  const bgColor = addressToColor(address);

  return (
    <section className="mb-10 rounded-xl border border-border bg-background p-6 sm:p-8">
      <div className="flex flex-col sm:flex-row sm:items-start gap-6">
        <div className="flex items-center gap-4">
          <div
            className="w-14 h-14 rounded-full flex items-center justify-center text-2xl flex-shrink-0 border-2 border-border"
            style={{ backgroundColor: `${bgColor}20` }}
            aria-hidden
          >
            🎧
          </div>
          <div>
            <h2 className="text-xl font-semibold text-foreground">{t.fanWallet.title}</h2>
            <p className="text-sm text-foreground/70 mt-0.5">{t.fanWallet.subtitle}</p>
            <p className="text-sm font-medium text-foreground/80 mt-2">
              {t.fanWallet.fanWalletLabel} • #{shortId}
            </p>
          </div>
        </div>

        <div className="flex-1 min-w-0">
          <p className="text-xs text-foreground/60 mb-1">{t.fanWallet.addressLabel}</p>
          <div className="flex flex-wrap items-center gap-2">
            <code className="text-sm font-mono text-foreground/90 bg-border/30 px-3 py-2 rounded-lg">
              {truncateAddress(address)}
            </code>
            <button
              type="button"
              onClick={copyAddress}
              className="px-3 py-2 text-sm rounded-lg border border-border hover:bg-border/30 transition-colors"
            >
              {copied ? t.fanWallet.copied : t.fanWallet.copy}
            </button>
          </div>
          <p className="text-xs text-foreground/50 mt-2">{t.fanWallet.addressHint}</p>
        </div>
      </div>

      <div className="mt-6 pt-6 border-t border-border space-y-3" role="status">
        <p className="text-sm font-medium text-foreground">{environmentLabel}</p>
        <p className="text-sm text-foreground/70">{t.fanWallet.depositClosedBody}</p>
        {/* depositsEnabled is fail-closed; never render exchange deposit CTAs */}
        {depositPolicy.depositsEnabled ? null : (
          <p className="text-xs text-foreground/50">{t.fanWallet.depositClosedHint}</p>
        )}
      </div>

      <div className="mt-6 p-4 rounded-lg border border-amber-500/30 bg-amber-500/5">
        <p className="text-sm font-medium text-foreground">{t.fanWallet.warningTitle}</p>
        <p className="text-sm text-foreground/80 mt-1">{t.fanWallet.warningText}</p>
      </div>

      <div className="mt-6">
        <button
          type="button"
          onClick={() => setAdvancedOpen((o) => !o)}
          className="text-sm text-foreground/60 hover:text-foreground transition-colors flex items-center gap-1"
        >
          <span className="text-foreground/50">{advancedOpen ? "▾" : "▸"}</span>
          {t.fanWallet.advancedToggle}
        </button>
        {advancedOpen && (
          <div className="mt-3 p-4 rounded-lg bg-border/10 text-sm font-mono text-foreground/70 space-y-2">
            <p>
              <span className="text-foreground/50">{t.fanWallet.advancedEnvironment}:</span>{" "}
              {environmentLabel}
            </p>
            <p>
              <span className="text-foreground/50">{t.fanWallet.advancedChainId}:</span>{" "}
              {String(appChain.id)}
            </p>
            <p>
              <span className="text-foreground/50">{t.fanWallet.advancedAddress}:</span>{" "}
              {address}
            </p>
            <p>
              <span className="text-foreground/50">{t.fanWallet.advancedWalletType}</span>
            </p>
            <p className="text-xs font-sans text-foreground/50 pt-1">{t.fanWallet.advancedTestOnly}</p>
          </div>
        )}
      </div>
    </section>
  );
}
