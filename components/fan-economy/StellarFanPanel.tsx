"use client";

import { useState } from "react";
import { usePrivy } from "@privy-io/react-auth";
import { useCreateWallet, useSignRawHash } from "@privy-io/react-auth/extended-chains";
import { getTranslations } from "@/lib/i18n";
import { useLocale } from "@/lib/locale/LocaleContext";

export type StellarPayoutView = {
  id: string;
  rewardEntitlementId: string;
  units: string;
  reservationState: string;
  executionStatus: string;
};

export type StellarFanState = {
  publicAddress: string | null;
  ownershipStatus: string;
  providerAssociation: string;
  providerLookupEnabled: boolean;
  accountStatus: string;
  trustlineStatus: string;
  xlmReserveStatus: string;
  delegatedSigning: "DISABLED";
  payouts?: StellarPayoutView[];
};

type LinkedAccount = { type?: string; chainType?: string; address?: string };

function stellarFromPrivy(accounts: LinkedAccount[] | undefined): string | null {
  const match = accounts?.find(
    (account) => account.type === "wallet" && account.chainType === "stellar" && account.address?.startsWith("G"),
  );
  return match?.address ?? null;
}

async function post(body: Record<string, unknown>) {
  const response = await fetch("/api/fan-economy", {
    method: "POST",
    credentials: "include",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const json = await response.json();
  if (!json.ok) throw new Error(String(json.error ?? "FAILED"));
  return json.value as { digestHex?: string | null; alreadyVerified?: boolean };
}

export default function StellarFanPanel({
  stellar,
  onChanged,
}: {
  stellar: StellarFanState | null;
  onChanged: () => Promise<void>;
}) {
  const copy = getTranslations(useLocale()).studio.fanEconomy.stellar;
  const { user } = usePrivy();
  const { createWallet } = useCreateWallet();
  const { signRawHash } = useSignRawHash();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [preparedWallet, setPreparedWallet] = useState<{ userId: string; address: string } | null>(null);
  const verified = stellar?.ownershipStatus === "VERIFIED";
  const address = stellar?.publicAddress;
  const privyAddress = stellarFromPrivy(user?.linkedAccounts as LinkedAccount[] | undefined) ??
    (preparedWallet?.userId === user?.id ? preparedWallet?.address : undefined);

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError(null);
    try {
      await action();
      await onChanged();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : copy.recoverable);
    } finally {
      setBusy(false);
    }
  }

  async function prepare() {
    await run(async () => {
      if (!user || privyAddress) return;
      const created = await createWallet({ chainType: "stellar" });
      const createdAddress = created.wallet.address;
      if (!createdAddress?.startsWith("G")) throw new Error("INVALID_STELLAR_ADDRESS");
      setPreparedWallet({ userId: user.id, address: createdAddress });
    });
  }

  async function verify() {
    await run(async () => {
      const publicAddress = privyAddress;
      if (!publicAddress) throw new Error(copy.privyUnavailable);
      const challenge = await post({ command: "beginStellarWalletChallenge" });
      if (challenge.alreadyVerified || !challenge.digestHex) return;
      const signed = await signRawHash({
        address: publicAddress,
        chainType: "stellar",
        hash: challenge.digestHex as `0x${string}`,
      });
      await post({
        command: "verifyStellarWalletOwnership",
        publicAddress,
        signature: signed.signature,
      });
    });
  }

  const provider =
    stellar?.providerAssociation === "ASSOCIATED"
      ? copy.providerAssociated
      : stellar?.providerAssociation === "MISMATCH"
        ? copy.providerMismatch
        : copy.providerPending;
  const account =
    stellar?.accountStatus === "present"
      ? copy.accountPresent
      : stellar?.accountStatus === "missing"
        ? copy.accountMissing
        : stellar?.accountStatus === "unavailable"
          ? copy.accountUnavailable
          : copy.accountNotQueried;
  const trustline =
    stellar?.trustlineStatus === "present"
      ? copy.trustlinePresent
      : stellar?.trustlineStatus === "missing"
        ? copy.trustlineMissing
        : stellar?.trustlineStatus === "unavailable"
          ? copy.trustlineUnavailable
          : copy.trustlineNotQueried;
  const reserve =
    stellar?.xlmReserveStatus === "present"
      ? copy.reservePresent
      : stellar?.xlmReserveStatus === "missing"
        ? copy.reserveMissing
        : stellar?.xlmReserveStatus === "unavailable"
          ? copy.reserveUnavailable
          : copy.reserveNotQueried;

  return (
    <section className="mb-8 rounded-2xl border border-border bg-background/80 p-5" aria-busy={busy}>
      <h2 className="text-lg font-semibold">{copy.title}</h2>
      <p className="mt-2 text-sm text-foreground/70">{copy.notice}</p>
      <div className="mt-4 space-y-1 text-sm" role="status">
        <p>{verified ? copy.ownershipVerified : copy.ownershipPending}</p>
        <p>{provider}</p>
        <p>{account}</p>
        <p>{trustline}</p>
        <p>{reserve}</p>
        <p className="text-foreground/60">{copy.delegatedOff}</p>
        {address ? (
          <p className="break-all font-mono text-xs text-foreground/70">
            {copy.address}: {address}
          </p>
        ) : null}
      </div>
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          className="rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-60"
          disabled={busy || verified || Boolean(privyAddress)}
          onClick={() => void prepare()}
        >
          {copy.prepare}
        </button>
        <button
          type="button"
          className="rounded-lg bg-accent px-3 py-2 text-sm font-medium text-background disabled:opacity-60"
          disabled={busy || verified || !privyAddress}
          onClick={() => void verify()}
        >
          {copy.sign}
        </button>
        {verified && stellar?.providerLookupEnabled && stellar.providerAssociation !== "ASSOCIATED" ? (
          <button
            type="button"
            className="rounded-lg border border-border px-3 py-2 text-sm disabled:opacity-60"
            disabled={busy}
            onClick={() => void run(async () => { await post({ command: "syncStellarProviderAssociation" }); })}
          >
            {copy.syncProvider}
          </button>
        ) : null}
      </div>
      {error ? <p className="mt-3 text-sm text-red-400">{error}. {copy.recoverable}</p> : null}
    </section>
  );
}
