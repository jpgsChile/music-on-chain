import { BPS_DENOMINATOR } from "./policy";

/**
 * Percent to basis points. Rejects values that are not exact hundredths.
 * Participation.revenueSharePercent remains a Float column; this guard is
 * the kernel boundary until that column moves to integer bps.
 * This module stays free of database imports so client quotes can use it.
 */
export function percentToBps(percent: number): number {
  if (!Number.isFinite(percent)) throw new Error("SHARE_PRECISION_LOSS");
  const scaled = percent * 100;
  const bps = Math.round(scaled);
  if (!Number.isInteger(bps) || bps < 0 || bps > BPS_DENOMINATOR) {
    throw new Error("INVALID_SHARE_BPS");
  }
  if (Math.abs(scaled - bps) > 1e-6) throw new Error("SHARE_PRECISION_LOSS");
  return bps;
}
