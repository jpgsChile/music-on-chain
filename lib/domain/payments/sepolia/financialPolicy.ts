/**
 * Pilot money rules. Test USDC is not cash. Productive accounting stays off.
 * These flags are not production settlement states.
 */
export const TESTNET_FINANCIAL_POLICY = {
  policyId: "moc-pilot-testnet-financial-policy-v1",
  testUsdcRepresentsRealMoney: false,
  blockchainExecutionCanBeVerified: true,
  finalityRequiresSufficientEvidence: true,
  reconciliationRequiresSnapshot: true,
  accessRequiresAuthorizationPolicy: true,
  productiveAccountingEnabled: false,
  realRevenueRecognized: false,
  secondPaymentPermitted: false,
  fundingVerifiedDefault: false,
} as const;

export function assertTestnetPolicyClosed(policy: typeof TESTNET_FINANCIAL_POLICY = TESTNET_FINANCIAL_POLICY): void {
  if (
    policy.testUsdcRepresentsRealMoney ||
    policy.productiveAccountingEnabled ||
    policy.realRevenueRecognized ||
    policy.secondPaymentPermitted ||
    policy.fundingVerifiedDefault
  ) {
    throw new Error("TESTNET_POLICY_UNLOCKED");
  }
}
