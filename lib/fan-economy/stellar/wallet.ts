import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { Networks, StrKey } from "@stellar/stellar-sdk";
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
  | { status: "observed"; exists: boolean; trustline: boolean | null; xlmReserve: boolean };

export type StellarAccountReader = {
  read(publicAddress: string): Promise<StellarAccountObservation>;
};

export function canonicalStellarChallenge(input: { actorRef: string; nonce: string }): string {
  return JSON.stringify(["moc:stellar-wallet:v1", STELLAR_WALLET_NETWORK, input.actorRef, input.nonce]);
}

export function accountReaderFromEnv(env: NodeJS.ProcessEnv = process.env): StellarAccountReader {
  const horizon = env.STELLAR_HORIZON_URL?.trim();
  if (!horizon) {
    return { async read() { return { status: "not_queried" }; } };
  }
  const root = horizon.replace(/\/$/, "");
  const issuer = env.STELLAR_USDC_ISSUER?.trim() ?? "";
  const issuerConfigured = StrKey.isValidEd25519PublicKey(issuer);
  return {
    async read(publicAddress: string) {
      try {
        if (!StrKey.isValidEd25519PublicKey(publicAddress)) return { status: "unavailable" };
        const options = { signal: AbortSignal.timeout(8000), cache: "no-store" as const };
        const network = await fetch(root, options);
        if (!network.ok || (await network.json()).network_passphrase !== Networks.TESTNET) {
          return { status: "unavailable" };
        }
        const response = await fetch(`${root}/accounts/${publicAddress}`, options);
        if (response.status === 404) {
          return { status: "observed", exists: false, trustline: false, xlmReserve: false };
        }
        if (!response.ok) return { status: "unavailable" };
        const body = (await response.json()) as {
          balances?: Array<{ asset_type?: string; asset_code?: string; asset_issuer?: string; balance?: string }>;
        };
        if (!Array.isArray(body.balances)) return { status: "unavailable" };
        const native = body.balances.find((row) => row.asset_type === "native");
        const nativeBalance = Number(native?.balance ?? "0");
        const trustline = issuerConfigured
          ? body.balances.some((row) => row.asset_code === "USDC" && row.asset_issuer === issuer)
          : null;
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
  const now = new Date();
  const message = canonicalStellarChallenge({ actorRef, nonce: randomUUID() });
  const expiresAt = new Date(now.getTime() + CHALLENGE_MS);
  await prisma.stellarWalletCapability.createMany({
    data: { actorRef, network: STELLAR_WALLET_NETWORK, challengeMessage: message, challengeExpiresAt: expiresAt },
    skipDuplicates: true,
  });
  await prisma.stellarWalletCapability.updateMany({
    where: {
      actorRef,
      network: STELLAR_WALLET_NETWORK,
      ownershipStatus: "UNVERIFIED",
      OR: [
        { challengeMessage: null },
        { challengeExpiresAt: null },
        { challengeExpiresAt: { lte: now } },
      ],
    },
    data: { challengeMessage: message, challengeExpiresAt: expiresAt },
  });
  const saved = await prisma.stellarWalletCapability.findUniqueOrThrow({ where: walletKey(actorRef) });
  if (saved.ownershipStatus === "VERIFIED") {
    return {
      alreadyVerified: true as const,
      publicAddress: saved.publicAddress,
      digestHex: null,
      expiresAt: null,
      delegatedSigning: DELEGATED_STELLAR_SIGNING,
    };
  }
  if (!saved.challengeMessage || !saved.challengeExpiresAt) throw new FanEconomyError("CHALLENGE_MISSING");
  return {
    alreadyVerified: false as const,
    publicAddress: saved.publicAddress,
    digestHex: sep53DigestHex(saved.challengeMessage),
    expiresAt: saved.challengeExpiresAt.toISOString(),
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
  const now = new Date();
  try {
    await prisma.stellarWalletCapability.updateMany({
      where: {
        id: row.id,
        ownershipStatus: "UNVERIFIED",
        challengeMessage: row.challengeMessage,
        challengeExpiresAt: { gt: now },
      },
      data: {
        publicAddress: input.publicAddress,
        ownershipStatus: "VERIFIED",
        ownershipVerifiedAt: now,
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
  const saved = await prisma.stellarWalletCapability.findUniqueOrThrow({ where: walletKey(actorRef) });
  if (saved.ownershipStatus === "VERIFIED") {
    if (saved.publicAddress === input.publicAddress) return saved;
    throw new FanEconomyError("WALLET_ALREADY_BOUND");
  }
  if (saved.challengeExpiresAt && saved.challengeExpiresAt.getTime() <= Date.now()) {
    throw new FanEconomyError("CHALLENGE_EXPIRED");
  }
  throw new FanEconomyError("CHALLENGE_CHANGED");
}

export async function syncStellarProviderAssociation(
  actorRef: string,
  subject: string,
  directory: StellarProviderDirectory,
  prisma: PrismaClient,
) {
  const row = await prisma.stellarWalletCapability.findUnique({ where: walletKey(actorRef) });
  if (!row) throw new FanEconomyError("WALLET_NOT_FOUND");
  if (!row.publicAddress || row.ownershipStatus !== "VERIFIED") {
    throw new FanEconomyError("CAPABILITY_REQUIRED");
  }
  const listed = await directory.listStellarAddresses(subject);
  if (listed === null) {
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
  if (kind === "trustline") {
    if (observation.trustline === null) return "not_queried";
    return observation.trustline ? "present" : "missing";
  }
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
