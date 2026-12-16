import { PrivyClient } from "@privy-io/node";
import { StrKey } from "@stellar/stellar-sdk";
import { FanEconomyError } from "@/lib/domain/fanEconomy/errors";
import type { StellarProviderDirectory } from "./wallet";

type LinkedAccount = {
  type: string;
  chain_type?: string;
  connector_type?: string;
  wallet_client_type?: string;
  address?: string;
};

export function createPrivyStellarDirectory(
  getUser: (subject: string) => Promise<{ id: string; linked_accounts: LinkedAccount[] }>,
): StellarProviderDirectory {
  return {
    async listStellarAddresses(subject) {
      try {
        const user = await getUser(subject);
        if (user.id !== subject) throw new Error("Unexpected Privy subject");
        return user.linked_accounts.flatMap((account) =>
          account.type === "wallet" &&
          account.chain_type === "stellar" &&
          account.connector_type === "embedded" &&
          account.wallet_client_type === "privy" &&
          account.address && StrKey.isValidEd25519PublicKey(account.address)
            ? [account.address]
            : [],
        );
      } catch {
        throw new FanEconomyError("STELLAR_PROVIDER_UNAVAILABLE");
      }
    },
  };
}

export function privyDirectoryCredentials(env = process.env) {
  const appId = env.PRIVY_APP_ID || env.NEXT_PUBLIC_PRIVY_APP_ID;
  const appSecret = env.PRIVY_APP_SECRET;
  if (env.MOC_STELLAR_PRIVY_DIRECTORY !== "true" || !appId || !appSecret) return null;
  return { appId, appSecret };
}

export function providerDirectoryFromEnv(): StellarProviderDirectory {
  const credentials = privyDirectoryCredentials();
  if (!credentials) return { async listStellarAddresses() { return null; } };
  const client = new PrivyClient({ ...credentials, timeout: 5000, maxRetries: 0 });
  return createPrivyStellarDirectory((subject) => client.users()._get(subject));
}
