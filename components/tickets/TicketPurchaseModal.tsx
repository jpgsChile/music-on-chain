"use client";

import { useState } from "react";
import Link from "next/link";
import type { TicketEvent } from "@/types/ticketNft";
import type { Artist } from "@/data/artists";
import { useWallets } from "@privy-io/react-auth";
import TestnetCheckoutNotice from "@/components/payments/TestnetCheckoutNotice";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";
import { useAuth } from "@/lib/auth/useAuth";

interface TicketPurchaseModalProps {
  event: TicketEvent;
  artist: Artist;
  artistWallet: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: () => void;
}

export default function TicketPurchaseModal(props: TicketPurchaseModalProps) {
  const { event, artist, artistWallet, isOpen, onClose, onSuccess } = props;
  void artist;
  void artistWallet;
  void onSuccess;
  const locale = useLocale();
  const t = getTranslations(locale);
  const { ready, login } = useAuth();
  const { wallets } = useWallets();
  const walletAddress = wallets[0]?.address ?? "";
  const [isProcessing] = useState(false);
  const [isSuccess] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleBuy = () => {
    setErrorMessage(t.purchase.checkoutUnavailable);
  };

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60"
      onClick={(e) => e.target === e.currentTarget && !isProcessing && onClose()}
    >
      <div className="bg-background border border-border rounded-xl max-w-md w-full p-6 shadow-xl">
        <h2 className="text-xl font-bold text-foreground">{event.title}</h2>
        <p className="text-sm text-foreground/70 mt-1">{event.description}</p>
        <p className="text-xs text-foreground/50 mt-2">
          {event.date} · {event.location}
        </p>
        <p className="text-lg font-semibold text-foreground mt-4">
          {event.price} {t.general.usdc}
        </p>
        <TestnetCheckoutNotice />
        {!walletAddress && (
          <p className="text-sm text-foreground/70 mt-3">{t.tickets.pleaseConnect}</p>
        )}
        {errorMessage && (
          <p className="text-sm text-red-500 mt-2">{errorMessage}</p>
        )}
        {isSuccess && (
          <div className="mt-2 space-y-1">
            <p className="text-sm text-emerald-500">{t.tickets.purchaseSuccess}</p>
            <Link href="/fan-dashboard" className="text-sm text-accent hover:underline">
              {t.tickets.goFanPortal}
            </Link>
          </div>
        )}
        <div className="mt-6 flex gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isProcessing}
            className="px-4 py-2 border border-border rounded-lg hover:bg-border/30 disabled:opacity-50"
          >
            {t.tickets.cancel}
          </button>
          {!walletAddress ? (
            <button
              type="button"
              onClick={login}
              disabled={!ready}
              className="px-4 py-2 bg-accent text-background font-medium rounded-lg hover:bg-accent-hover disabled:opacity-50"
            >
              {ready ? t.auth.connectCta : t.auth.loading}
            </button>
          ) : (
            <button
              type="button"
              onClick={handleBuy}
              disabled
              className="px-4 py-2 bg-accent text-background font-medium rounded-lg hover:bg-accent-hover disabled:opacity-50"
            >
              {t.purchase.checkoutUnavailable}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
