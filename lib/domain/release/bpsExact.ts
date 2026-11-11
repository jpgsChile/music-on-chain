/**
 * Exact Float percent → integer basis points (D-G4-04).
 * 1% = 100 bps; 100% = 10_000 bps.
 * Returns null when conversion would require rounding (fail closed).
 */

const BPS_SCALE = 100;
const MAX_BPS = 10_000;
const EPS = 1e-9;

export function exactPercentToBps(percent: number): number | null {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  const raw = percent * BPS_SCALE;
  const rounded = Math.round(raw);
  if (Math.abs(raw - rounded) > EPS) return null;
  if (rounded < 0 || rounded > MAX_BPS) return null;
  return rounded;
}
