/**
 * USDC is the target asset for a future real Stellar payment.
 * Identity is network + issuer. The symbol alone is not an issuer.
 * This phase does not send Stellar payments and does not create a new token.
 */

export type SettlementNetwork = "base" | "stellar";

export type UsdcIdentity = {
  code: "USDC";
  network: SettlementNetwork;
  /** Stellar issuer account, or the EVM token contract. Required. */
  issuer: string;
};

export function assertUsdcIdentity(asset: UsdcIdentity): void {
  if (asset.code !== "USDC") throw new Error("ASSET_CODE_MISMATCH");
  const issuer = asset.issuer.trim();
  if (!issuer) throw new Error("ASSET_ISSUER_REQUIRED");
  if (asset.network === "stellar") {
    if (issuer.startsWith("0x") || issuer.length < 56) throw new Error("ASSET_ISSUER_REQUIRED");
    return;
  }
  if (!/^0x[a-fA-F0-9]{40}$/.test(issuer)) throw new Error("ASSET_ISSUER_REQUIRED");
}

/** Real Stellar transfers are out of scope for this phase. */
export function assertStellarPaymentsDisabled(network: string | undefined): void {
  if (network === "stellar") throw new Error("STELLAR_PAYMENTS_NOT_ENABLED");
}
