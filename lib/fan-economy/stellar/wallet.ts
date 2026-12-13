import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { FanEconomyError } from "@/lib/domain/fanEconomy/errors";
import { assertStellarGAddress } from "./address";
import { sep53DigestHex, verifySep53Signature } from "./sep53";

export const STELLAR_WALLET_NETWORK = "testnet";
export const DELEGATED_STELLAR_SIGNING = "DISABLED" as const;
const CHALLENGE_MS = 10 * 60 * 1000;

export type StellarProviderDirectory = {
  listStellarAddresses(subject: string): Promise<string[] | null>;
};

export type StellarAccountObservation =
  | { status: "not_queried" }
  | { status: "unavailable" }
  | { status: "observed"; exists: boolean; trustline: boolean; xlmReserve: boolean };

export type StellarAccountReader = {
  read(publicAddress: string): Promise<StellarAccountObservation>;
};

export function canonicalStellarChallenge(input: { actorRef: string; nonce: string }): string {
  return JSON.stringify(["moc:stellar-wallet:v1", STELLAR_WALLET_NETWORK, input.actorRef, input.nonce]);
}

/** Provider metadata is not a live directory until a reviewed server adapter is configured. */
export function providerDirectoryFromEnv(): StellarProviderDirectory {
  return {
    async listStellarAddresses() {
      return null;
    },
  };
}

export function accountReaderFromEnv(env: NodeJS.ProcessEnv = process.env): StellarAccountReader {
  const horizon = env.STELLAR_HORIZON_URL?.trim();
  if (!horizon) {
    return { async read() { return { status: "not_queried" }; } };
  }
  const issuer = env.STELLAR_USDC_ISSUER?.trim() ?? "";
  return {
    async read(publicAddress: string) {
      try {
        const response = await fetch(`${horizon.replace(/\/$/, "")}/accounts/${publicAddress}`);
        if (response.status === 404) {
          return { status: "observed", exists: false, trustline: false, xlmReserve: false };
        }
        if (!response.ok) return { status: "unavailable" };
        const body = (await response.json()) as {
          balances?: Array<{ asset_type?: string; asset_code?: string; asset_issuer?: string; balance?: string }>;
        };
        const native = body.balances?.find((row) => row.asset_type === "native");
        const nativeBalance = Number(native?.balance ?? "0");
        const trustline = Boolean(
          issuer &&
            body.balances?.some(
              (row) => row.asset_code === "USDC" && row.asset_issuer === issuer,
            ),
        );
        return {
          status: "observed",
          exists: true,
          trustline,
          xlmReserve: Number.isFinite(nativeBalance) && nativeBalance >= 2,
        };
      } catch {
        return { status: "unavailable" };
      }
    },
  };
}

function walletKey(actorRef: string) {
  return { actorRef_network: { actorRef, network: STELLAR_WALLET_NETWORK } };
}

export async function beginStellarWalletChallenge(actorRef: string, prisma: PrismaClient) {
  const existing = await prisma.stellarWalletCapability.findUnique({ where: walletKey(actorRef) });
  if (existing?.ownershipStatus === "VERIFIED" && existing.publicAddress) {
    return {
      alreadyVerified: true as const,
      publicAddress: existing.publicAddress,
      digestHex: null,
      expiresAt: null,
      delegatedSigning: DELEGATED_STELLAR_SIGNING,
    };
  }
  const message = canonicalStellarChallenge({ actorRef, nonce: randomUUID() });
  const expiresAt = new Date(Date.now() + CHALLENGE_MS);
  const saved = existing
    ? await prisma.stellarWalletCapability.update({
        where: { id: existing.id },
        data: { challengeMessage: message, challengeExpiresAt: expiresAt },
      })
    : await prisma.stellarWalletCapability.create({
        data: {
          actorRef,
          network: STELLAR_WALLET_NETWORK,
          challengeMessage: message,
          challengeExpiresAt: expiresAt,
        },
      });
  return {
    alreadyVerified: false as const,
    publicAddress: saved.publicAddress,
    digestHex: sep53DigestHex(message),
    expiresAt: expiresAt.toISOString(),
    delegatedSigning: DELEGATED_STELLAR_SIGNING,
  };
}

export async function verifyStellarWalletOwnership(
  actorRef: string,
  input: { publicAddress: string; signature: string },
  prisma: PrismaClient,
) {
  assertStellarGAddress(input.publicAddress);
  const row = await prisma.stellarWalletCapability.findUnique({ where: walletKey(actorRef) });
  if (!row) throw new FanEconomyError("CHALLENGE_MISSING");
  if (row.ownershipStatus === "VERIFIED" && row.publicAddress === input.publicAddress) return row;
  if (row.ownershipStatus === "VERIFIED") throw new FanEconomyError("WALLET_ALREADY_BOUND");
  if (!row.challengeMessage || !row.challengeExpiresAt) throw new FanEconomyError("CHALLENGE_MISSING");
  if (row.challengeExpiresAt.getTime() <= Date.now()) throw new FanEconomyError("CHALLENGE_EXPIRED");
  const signed = verifySep53Signature({
    message: row.challengeMessage,
    signature: input.signature,
    publicAddress: input.publicAddress,
  });
  if (!signed) throw new FanEconomyError("SIGNATURE_REJECTED");
  try {
    return await prisma.stellarWalletCapability.update({
      where: { id: row.id },
      data: {
        publicAddress: input.publicAddress,
        ownershipStatus: "VERIFIED",
        ownershipVerifiedAt: new Date(),
        challengeMessage: null,
        challengeExpiresAt: null,
      },
    });
  } catch (error) {
    if (typeof error === "object" && error !== null && "code" in error && error.code === "P2002") {
      throw new FanEconomyError("ADDRESS_IN_USE");
    }
    throw error;
  }
}

export async function syncStellarProviderAssociation(
  actorRef: string,
  subject: string,
  directory: StellarProviderDirectory,
  prisma: PrismaClient,
) {
  const row = await prisma.stellarWalletCapability.findUnique({ where: walletKey(actorRef) });
  if (!row) throw new FanEconomyError("WALLET_NOT_FOUND");
  const listed = await directory.listStellarAddresses(subject);
  if (listed === null) {
    return { wallet: row, providerQuery: "NOT_CONFIGURED" as const };
  }
  if (!row.publicAddress) {
    return { wallet: row, providerQuery: "NOT_CONFIGURED" as const };
  }
  const providerAssociation = listed.includes(row.publicAddress) ? "ASSOCIATED" : "MISMATCH";
  const wallet = await prisma.stellarWalletCapability.update({
    where: { id: row.id },
    data: { providerAssociation },
  });
  return { wallet, providerQuery: "OBSERVED" as const };
}

function facet(observation: StellarAccountObservation, kind: "account" | "trustline" | "xlmReserve") {
  if (observation.status !== "observed") return observation.status;
  if (kind === "account") return observation.exists ? "present" : "missing";
  if (!observation.exists) return "missing";
  if (kind === "trustline") return observation.trustline ? "present" : "missing";
  return observation.xlmReserve ? "present" : "missing";
}

export async function readStellarFanView(
  actorRef: string,
  prisma: PrismaClient,
  reader: StellarAccountReader = accountReaderFromEnv(),
) {
  const wallet = await prisma.stellarWalletCapability.findUnique({ where: walletKey(actorRef) });
  const observation = wallet?.publicAddress
    ? await reader.read(wallet.publicAddress)
    : ({ status: "not_queried" } as const);
  return {
    publicAddress: wallet?.publicAddress ?? null,
    ownershipStatus: wallet?.ownershipStatus ?? "UNVERIFIED",
    providerAssociation: wallet?.providerAssociation ?? "NONE",
    accountStatus: facet(observation, "account"),
    trustlineStatus: facet(observation, "trustline"),
    xlmReserveStatus: facet(observation, "xlmReserve"),
    delegatedSigning: DELEGATED_STELLAR_SIGNING,
  };
}
