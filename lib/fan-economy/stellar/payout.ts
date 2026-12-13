import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { canonicalHash, remainingUnits } from "@/lib/domain/fanEconomy/amounts";
import { FanEconomyError, isFanEconomyError } from "@/lib/domain/fanEconomy/errors";
import { STELLAR_WALLET_NETWORK } from "./wallet";

function isUnique(error: unknown): boolean {
  return typeof error === "object" && error !== null && "code" in error && (error as { code: string }).code === "P2002";
}

export async function listStellarPayouts(actorRef: string, prisma: PrismaClient) {
  return prisma.stellarPayoutIntent.findMany({
    where: { actorRef },
    orderBy: { createdAt: "desc" },
    select: {
      id: true,
      rewardEntitlementId: true,
      units: true,
      asset: true,
      scale: true,
      reservationState: true,
      executionStatus: true,
      beneficiary: true,
    },
  });
}

async function reserveOnce(
  input: { actorRef: string; rewardEntitlementId: string; units: bigint; idempotencyKey: string },
  prisma: PrismaClient,
) {
  const idempotencyKey = input.idempotencyKey.trim();
  if (!/^[A-Za-z0-9:_-]{8,80}$/.test(idempotencyKey)) throw new FanEconomyError("INVALID_IDEMPOTENCY_KEY");
  if (input.units <= 0n) throw new FanEconomyError("INVALID_AMOUNT");

  try {
    return await prisma.$transaction(async (tx) => {
      const existing = await tx.stellarPayoutIntent.findUnique({
        where: { actorRef_idempotencyKey: { actorRef: input.actorRef, idempotencyKey } },
      });
      const reward = await tx.rewardEntitlement.findUnique({ where: { id: input.rewardEntitlementId } });
      if (!reward || reward.fanActorRef !== input.actorRef) throw new FanEconomyError("FORBIDDEN");
      const wallet = await tx.stellarWalletCapability.findUnique({
        where: { actorRef_network: { actorRef: input.actorRef, network: STELLAR_WALLET_NETWORK } },
      });
      if (!wallet || wallet.ownershipStatus !== "VERIFIED" || !wallet.publicAddress) {
        if (existing) return existing;
        throw new FanEconomyError("CAPABILITY_REQUIRED");
      }
      const payloadHash = canonicalHash({
        actorRef: input.actorRef,
        rewardEntitlementId: reward.id,
        units: input.units.toString(),
        asset: reward.asset,
        scale: String(reward.scale),
        beneficiary: wallet.publicAddress,
      });
      if (existing) {
        if (existing.payloadHash !== payloadHash) throw new FanEconomyError("PAYOUT_PAYLOAD_CONFLICT");
        return existing;
      }
      const left = remainingUnits({
        authorizedUnits: BigInt(reward.authorizedUnits),
        consumedUnits: BigInt(reward.consumedUnits),
        releasedUnits: BigInt(reward.releasedUnits),
        reservedUnits: BigInt(reward.reservedUnits),
      });
      if (input.units > left) throw new FanEconomyError("INSUFFICIENT_REMAINING");
      const moved = await tx.rewardEntitlement.updateMany({
        where: {
          id: reward.id,
          version: reward.version,
          consumedUnits: reward.consumedUnits,
          releasedUnits: reward.releasedUnits,
          reservedUnits: reward.reservedUnits,
        },
        data: {
          reservedUnits: (BigInt(reward.reservedUnits) + input.units).toString(),
          version: { increment: 1 },
        },
      });
      if (moved.count !== 1) throw new FanEconomyError("CONCURRENCY_CONFLICT");
      return tx.stellarPayoutIntent.create({
        data: {
          id: `payout:${randomUUID()}`,
          actorRef: input.actorRef,
          rewardEntitlementId: reward.id,
          walletCapabilityId: wallet.id,
          beneficiary: wallet.publicAddress,
          units: input.units.toString(),
          asset: reward.asset,
          scale: reward.scale,
          idempotencyKey,
          payloadHash,
          reservationState: "RESERVED",
          executionStatus: "NOT_SUBMITTED",
        },
      });
    });
  } catch (error) {
    if (!isUnique(error)) throw error;
    const existing = await prisma.stellarPayoutIntent.findUnique({
      where: { actorRef_idempotencyKey: { actorRef: input.actorRef, idempotencyKey } },
    });
    if (!existing) throw error;
    const wallet = await prisma.stellarWalletCapability.findUnique({
      where: { actorRef_network: { actorRef: input.actorRef, network: STELLAR_WALLET_NETWORK } },
    });
    const payloadHash = canonicalHash({
      actorRef: input.actorRef,
      rewardEntitlementId: input.rewardEntitlementId,
      units: input.units.toString(),
      asset: existing.asset,
      scale: String(existing.scale),
      beneficiary: wallet?.publicAddress ?? existing.beneficiary,
    });
    if (existing.payloadHash !== payloadHash) throw new FanEconomyError("PAYOUT_PAYLOAD_CONFLICT");
    return existing;
  }
}

export async function reserveStellarPayout(
  input: { actorRef: string; rewardEntitlementId: string; units: bigint; idempotencyKey: string },
  prisma: PrismaClient,
) {
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await reserveOnce(input, prisma);
    } catch (error) {
      if (isFanEconomyError(error) && error.code === "CONCURRENCY_CONFLICT") continue;
      throw error;
    }
  }
  throw new FanEconomyError("CONCURRENCY_CONFLICT");
}
