import { createHmac, randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { hash, Keypair } from "@stellar/stellar-sdk";
import { getPrisma } from "@/lib/db";
import { remainingUnits } from "@/lib/domain/fanEconomy/amounts";
import { FanEconomyError, isFanEconomyError } from "@/lib/domain/fanEconomy/errors";
import { INSTAWARDS_DEMO_CLAIM_UNITS } from "./instawardsDemoConstants";
import { acceptMission } from "./service";

const DEMO_DATABASE = "/moc_instawards_demo";

export function instawardsDemoConfig(env = process.env) {
  const pepper = env.MOC_INSTAWARDS_DEMO_PEPPER?.trim();
  if (
    env.MOC_INSTAWARDS_WEEK1_DEMO !== "true" ||
    (env.NODE_ENV !== "development" && env.NODE_ENV !== "test") ||
    !pepper || pepper.length < 32 ||
    !["", "off"].includes(env.MOC_TRUST_EXECUTION?.trim() ?? "") ||
    !["", "mock"].includes(env.MOC_SETTLEMENT_ADAPTER?.trim() ?? "")
  ) return null;

  try {
    const database = new URL(env.DATABASE_URL ?? "");
    const localDatabase =
      ["postgresql:", "postgres:"].includes(database.protocol) &&
      ["localhost", "127.0.0.1", "[::1]"].includes(database.hostname) &&
      database.pathname === DEMO_DATABASE &&
      !database.search;
    return localDatabase ? { pepper } : null;
  } catch {
    return null;
  }
}

export async function readInstawardsDemo(actorRef: string, prisma = getPrisma()) {
  const [wallet, claims] = await Promise.all([
    prisma.instawardsDemoWallet.findUnique({
      where: { actorRef },
      select: { publicAddress: true },
    }),
    prisma.instawardsDemoClaim.findMany({
      where: { rewardEntitlement: { fanActorRef: actorRef } },
      orderBy: { createdAt: "desc" },
      select: { id: true, rewardEntitlementId: true, beneficiary: true, amountMinor: true },
    }),
  ]);
  return { wallet, claims };
}

// The Lab derives a fixture wallet per Actor and proves the key with SEP-53.
// Here the verified session supplies the Actor and the proof stays entirely local.
export async function ensureInstawardsDemoWallet(actorRef: string, pepper: string, prisma = getPrisma()) {
  const existing = await prisma.instawardsDemoWallet.findUnique({ where: { actorRef } });
  if (existing) return existing;

  const seed = createHmac("sha256", pepper).update(`moc-instawards-week1|stellar|testnet|${actorRef}`).digest();
  const key = Keypair.fromRawEd25519Seed(seed);
  const publicAddress = key.publicKey();
  const challenge = JSON.stringify(["moc:instawards:week1", "testnet", actorRef, publicAddress, randomUUID()]);
  const digest = hash(Buffer.from(`Stellar Signed Message:\n${challenge}`, "utf8"));
  if (!Keypair.fromPublicKey(publicAddress).verify(digest, key.sign(digest))) {
    throw new FanEconomyError("DEMO_WALLET_PROOF_FAILED");
  }

  await prisma.instawardsDemoWallet.createMany({
    data: { actorRef, publicAddress, verifiedAt: new Date() },
    skipDuplicates: true,
  });
  return prisma.instawardsDemoWallet.findUniqueOrThrow({ where: { actorRef } });
}

async function requireDemoWallet(actorRef: string, prisma: PrismaClient) {
  const wallet = await prisma.instawardsDemoWallet.findUnique({ where: { actorRef } });
  if (!wallet) throw new FanEconomyError("DEMO_WALLET_REQUIRED");
  return wallet;
}

export async function joinInstawardsDemoMission(actorRef: string, missionId: string, prisma = getPrisma()) {
  await requireDemoWallet(actorRef, prisma);
  try {
    return await acceptMission({ fanActorRef: actorRef, missionId }, prisma);
  } catch (error) {
    if (!isFanEconomyError(error) || error.code !== "ASSIGNMENT_EXISTS") throw error;
    const assignment = await prisma.missionAssignment.findUnique({
      where: { fanActorRef_missionId: { fanActorRef: actorRef, missionId } },
    });
    if (!assignment) throw error;
    return assignment;
  }
}

// The recording demonstrates a single fixed request per entitlement, as in Week 1.
// It records a simulated pending claim and never changes the product balance or submits a tx.
export async function requestInstawardsDemoClaim(actorRef: string, entitlementId: string, prisma = getPrisma()) {
  const wallet = await requireDemoWallet(actorRef, prisma);
  const entitlement = await prisma.rewardEntitlement.findFirst({
    where: { id: entitlementId, fanActorRef: actorRef },
    include: { instawardsDemoClaim: true },
  });
  if (!entitlement) throw new FanEconomyError("FORBIDDEN");
  if (entitlement.instawardsDemoClaim) return entitlement.instawardsDemoClaim;

  const remaining = remainingUnits({
    authorizedUnits: BigInt(entitlement.authorizedUnits),
    consumedUnits: BigInt(entitlement.consumedUnits),
    releasedUnits: BigInt(entitlement.releasedUnits),
  });
  if (entitlement.asset !== "USDC" || entitlement.scale !== 6 || remaining < INSTAWARDS_DEMO_CLAIM_UNITS) {
    throw new FanEconomyError("DEMO_CLAIM_UNAVAILABLE");
  }

  await prisma.instawardsDemoClaim.createMany({
    data: {
      rewardEntitlementId: entitlement.id,
      beneficiary: wallet.publicAddress,
      amountMinor: INSTAWARDS_DEMO_CLAIM_UNITS.toString(),
    },
    skipDuplicates: true,
  });
  return prisma.instawardsDemoClaim.findUniqueOrThrow({ where: { rewardEntitlementId: entitlement.id } });
}
