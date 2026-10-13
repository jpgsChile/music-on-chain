/**
 * Product / economic policy. Versionable. Not an immutable kernel constant.
 * White Paper 95/5 + separate convenience fee lives here as product policy v1,
 * not as a property of Revenue.
 */

export type FeeKind = "protocol" | "convenience" | "other";

export type ProtocolFeePolicy = {
  policyId: string;
  version: number;
  /** Basis points of gross, withheld from the creator pool. */
  protocolFeeBps: number;
  /** Basis points of gross, charged to the buyer. Not taken from net distributable. */
  convenienceFeeBps: number;
};

export const BPS_DENOMINATOR = 10_000;

/**
 * Historical sales policy. Rows already stored with this id and version
 * keep these amounts. A retry must return that row, not this constant.
 */
export const MOC_PRODUCT_FEE_POLICY_V1: ProtocolFeePolicy = {
  policyId: "moc-product-fee-v1",
  version: 1,
  protocolFeeBps: 500,
  convenienceFeeBps: 0,
};

/**
 * Current sales policy.
 * 1_000 bps (10%) is the protocol commission, payable to the treasury Actor.
 * The other 9_000 bps (90%) is the creative pool before any explicit
 * attributable cost. It is not a guaranteed net if a classified cost is
 * later deducted from that pool.
 * Creative shares still sum to 10_000 bps of the pool. MOC is not a
 * collaborator in that sum.
 * The existing convenience fee, when non-zero, is buyer-borne and is not
 * taken from this pool. Do not invent additional fees.
 */
export const MOC_PRODUCT_FEE_POLICY_V2: ProtocolFeePolicy = {
  policyId: "moc-product-fee-v2",
  version: 2,
  protocolFeeBps: 1000,
  convenienceFeeBps: 0,
};

/** New sales use v2. Historical revenues keep the policy stored on the row. */
export function currentSalesFeePolicy(): ProtocolFeePolicy {
  return MOC_PRODUCT_FEE_POLICY_V2;
}

/**
 * Fan Economy redemption. 0 bps. Reward units are not USDC and are not cash.
 * This policy does not charge the sales commission again on the same fact.
 * A reserve commitment is not custody of tokens.
 */
export const MOC_REDEMPTION_FEE_POLICY_V1: ProtocolFeePolicy = {
  policyId: "moc-redemption-fee-v1",
  version: 1,
  protocolFeeBps: 0,
  convenienceFeeBps: 0,
};

export function creatorShareBps(policy: ProtocolFeePolicy): number {
  return BPS_DENOMINATOR - policy.protocolFeeBps;
}

export function assertFeePolicy(policy: ProtocolFeePolicy): void {
  if (!policy.policyId.trim()) throw new Error("INVALID_FEE_POLICY");
  if (!Number.isInteger(policy.version) || policy.version < 1) {
    throw new Error("INVALID_FEE_POLICY");
  }
  if (!isValidBps(policy.protocolFeeBps) || !isValidBps(policy.convenienceFeeBps)) {
    throw new Error("INVALID_FEE_BPS");
  }
}

export function isValidBps(bps: number): boolean {
  return Number.isInteger(bps) && bps >= 0 && bps <= BPS_DENOMINATOR;
}
