"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { PrivyProvider, type PrivyClientConfig } from "@privy-io/react-auth";
import { WagmiProvider } from "@privy-io/wagmi";
import { config, appChain } from "@/lib/wagmi";
import { useState, useEffect } from "react";
import { classifyPrivyAppId } from "@/lib/auth/privyAppId";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";

const privyConfig = {
  loginMethods: ["wallet", "google", "email", "passkey"],
  appearance: {
    theme: "dark",
    walletList: ["metamask", "coinbase_wallet"],
  },
  embeddedWallets: {
    ethereum: {
      createOnLogin: "users-without-wallets",
    },
  },
  defaultChain: appChain,
  supportedChains: [appChain],
} as PrivyClientConfig;

type Props = { children: React.ReactNode };

function MissingPrivyConfig() {
  const t = getTranslations(useLocale());
  return (
    <div className="min-h-screen flex items-center justify-center bg-background text-foreground px-4">
      <div className="max-w-lg w-full border border-border rounded-2xl p-8 bg-border/10 space-y-4">
        <h1 className="text-xl font-bold">{t.privySetup.title}</h1>
        <p className="text-sm text-foreground/70">{t.privySetup.body}</p>
        <ol className="text-sm text-foreground/80 list-decimal list-inside space-y-2">
          <li>{t.privySetup.stepCreate}</li>
          <li>
            <code className="text-accent">NEXT_PUBLIC_PRIVY_APP_ID</code>
          </li>
          <li>{t.privySetup.stepEnv}</li>
          <li>{t.privySetup.stepRestart}</li>
        </ol>
        <p className="text-xs text-foreground/50">{t.privySetup.notAuthenticated}</p>
      </div>
    </div>
  );
}

export default function WagmiProviderWrapper(props: Props) {
  const { children } = props;
  const t = getTranslations(useLocale());
  const [queryClient] = useState(() => new QueryClient());
  const [mounted, setMounted] = useState(false);
  const appId = process.env.NEXT_PUBLIC_PRIVY_APP_ID;

  useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted || typeof window === "undefined") {
    return (
      <div className="min-h-screen flex items-center justify-center bg-background text-foreground">
        <span className="animate-pulse">{t.privySetup.loading}</span>
      </div>
    );
  }

  if (!appId || classifyPrivyAppId(appId) !== "PRESENT_UNVERIFIED") {
    return <MissingPrivyConfig />;
  }

  return (
    <PrivyProvider appId={appId} config={privyConfig}>
      <QueryClientProvider client={queryClient}>
        <WagmiProvider config={config}>{children}</WagmiProvider>
      </QueryClientProvider>
    </PrivyProvider>
  );
}
