/**
 * Simulated catalog quote. Not a verified payment and not a settlement.
 * The fee comes from the sales policy passed in. New quotes use policy v2.
 * Historical ledger rows keep the bps stored on the revenue.
 * Splits here still key off wallet for the mock catalog only.
 */

import { Track } from "@/types";
import { priceToMinorUnits } from "@/lib/domain/economics/money";
import {
  BPS_DENOMINATOR,
  MOC_PRODUCT_FEE_POLICY_V2,
  type ProtocolFeePolicy,
} from "@/lib/domain/economics/policy";
import { percentToBps } from "@/lib/domain/economics/shareBps";

const SCALE = 6;

export interface PurchaseBreakdown {
  trackPrice: number;
  platformFee: number;
  netAmount: number;
  splits: SplitBreakdown[];
  policyId: string;
  policyVersion: number;
  protocolFeeBps: number;
  /** This surface is a simulated quote, not a received payment. */
  funding: "simulated";
}

export interface SplitBreakdown {
  walletAddress: string;
  percentage: number;
  amount: number;
  role?: string;
}

function unitsToMajor(units: bigint): number {
  return Number(units) / 10 ** SCALE;
}

/**
 * Quote a simulated sale. Creative splits are applied to the pool after the
 * protocol fee. The 90% pool is not a guaranteed net if another classified
 * cost is deducted later. This function does not add MOC as a collaborator.
 */
export function calculatePurchaseBreakdown(
  track: Track,
  policy: ProtocolFeePolicy = MOC_PRODUCT_FEE_POLICY_V2
): PurchaseBreakdown {
  const grossUnits = priceToMinorUnits(track.price, SCALE);
  const protocolUnits = (grossUnits * BigInt(policy.protocolFeeBps)) / BigInt(BPS_DENOMINATOR);
  const netUnits = grossUnits - protocolUnits;
  const shares = track.splits.map((split) => ({
    walletAddress: split.walletAddress,
    percentage: split.percentage,
    bps: percentToBps(split.percentage),
    role: split.role,
  }));
  const bpsSum = shares.reduce((sum, share) => sum + share.bps, 0);
  if (bpsSum !== BPS_DENOMINATOR) throw new Error("SHARES_MUST_SUM_TO_10000_BPS");

  let allocated = 0n;
  const splits: SplitBreakdown[] = shares.map((share, index) => {
    const units =
      index === shares.length - 1
        ? netUnits - allocated
        : (netUnits * BigInt(share.bps)) / BigInt(BPS_DENOMINATOR);
    allocated += units;
    return {
      walletAddress: share.walletAddress,
      percentage: share.percentage,
      amount: unitsToMajor(units),
      role: share.role,
    };
  });

  return {
    trackPrice: unitsToMajor(grossUnits),
    platformFee: unitsToMajor(protocolUnits),
    netAmount: unitsToMajor(netUnits),
    splits,
    policyId: policy.policyId,
    policyVersion: policy.version,
    protocolFeeBps: policy.protocolFeeBps,
    funding: "simulated",
  };
}

export function formatPolicyTemplate(template: string, policy: ProtocolFeePolicy = MOC_PRODUCT_FEE_POLICY_V2): string {
  const percent = String(policy.protocolFeeBps / 100);
  const creative = String((BPS_DENOMINATOR - policy.protocolFeeBps) / 100);
  return template.replaceAll("{{percent}}", percent).replaceAll("{{creative}}", creative);
}

/**
 * Format USDC amount to 2 decimal places
 */
export function formatUSDC(amount: number): string {
  return amount.toFixed(2);
}
