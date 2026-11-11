/**
 * Fail-closed USDC deposit UX policy.
 * Real commercial deposits require an explicit future authorization — never
 * inferred from chainId alone.
 */

export const BASE_SEPOLIA_CHAIN_ID = 84532;
export const BASE_MAINNET_CHAIN_ID = 8453;

export type DepositEnvironmentKind = "base_sepolia" | "base_mainnet" | "unknown";

export type UsdcDepositAssessment = {
  /** Always false until an explicit commercial enablement ships. */
  depositsEnabled: boolean;
  environmentKind: DepositEnvironmentKind;
  isBaseSepolia: boolean;
  /** Product label for the configured app chain (not a deposit invitation). */
  environmentLabelEs: string;
  environmentLabelEn: string;
};

/**
 * Assess whether the UI may invite USDC deposits for the given chain id.
 * Fail-closed: no chainId enables deposits by default — including Base mainnet.
 */
export function assessUsdcDepositPolicy(chainId: number): UsdcDepositAssessment {
  if (chainId === BASE_SEPOLIA_CHAIN_ID) {
    return {
      depositsEnabled: false,
      environmentKind: "base_sepolia",
      isBaseSepolia: true,
      environmentLabelEs: "Base Sepolia — Entorno de pruebas",
      environmentLabelEn: "Base Sepolia — Test environment",
    };
  }
  if (chainId === BASE_MAINNET_CHAIN_ID) {
    return {
      depositsEnabled: false,
      environmentKind: "base_mainnet",
      isBaseSepolia: false,
      environmentLabelEs: "Base — Depósitos no habilitados",
      environmentLabelEn: "Base — Deposits not enabled",
    };
  }
  return {
    depositsEnabled: false,
    environmentKind: "unknown",
    isBaseSepolia: false,
    environmentLabelEs: "Entorno no autorizado para depósitos",
    environmentLabelEn: "Environment not authorized for deposits",
  };
}

export function usdcDepositUiAllowed(chainId: number): boolean {
  return assessUsdcDepositPolicy(chainId).depositsEnabled;
}
