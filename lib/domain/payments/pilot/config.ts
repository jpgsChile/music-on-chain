import { BASE_SEPOLIA_CHAIN_ID } from "@/lib/domain/economics/execution/base/sepoliaGuard";

/**
 * Circle documents this Base Sepolia test token. It has no financial value.
 * This build does not treat the address as active: bytecode was not read
 * from a chain, and activation stays locked.
 *
 * Source, read 2026-10-29:
 * https://developers.circle.com/stablecoins/usdc-contract-addresses
 */
export const CIRCLE_BASE_SEPOLIA_USDC_CANDIDATE = {
  address: "0x036CbD53842c5426634e7929541eC2318f3dCF7e",
  decimals: 6,
  symbol: "USDC",
  networkName: "Base Sepolia",
  chainId: BASE_SEPOLIA_CHAIN_ID,
  financialValue: false,
  bytecodeVerifiedOnChain: false,
  source: "https://developers.circle.com/stablecoins/usdc-contract-addresses",
  sourceObservedOn: "2026-10-29",
} as const;

export type PilotChainConfig = {
  ready: false;
  activation: "CLOSED";
  reason: "ACTIVATION_BUILD_LOCKED";
  chainId: typeof BASE_SEPOLIA_CHAIN_ID;
  usdc: typeof CIRCLE_BASE_SEPOLIA_USDC_CANDIDATE;
  purchaseContract: null;
  primaryRpc: null;
  secondaryRpc: null;
  treasuryWallet: null;
  signer: "NOT_CONFIGURED";
  fundingVerifiedPermitted: false;
  accountingRecognitionPermitted: false;
  ignoredSecretNames: string[];
};

const SECRET_NAME = /KEY|SECRET|PRIVATE|MNEMONIC|SEED/i;

/**
 * Fail closed. Environment values cannot open Base Sepolia in this build.
 * Secret-shaped names are listed, never read into the result.
 */
export function resolvePilotChainConfig(
  env: Record<string, string | undefined> = {},
): PilotChainConfig {
  const ignoredSecretNames = Object.keys(env).filter((name) => SECRET_NAME.test(name)).sort();
  return {
    ready: false,
    activation: "CLOSED",
    reason: "ACTIVATION_BUILD_LOCKED",
    chainId: BASE_SEPOLIA_CHAIN_ID,
    usdc: CIRCLE_BASE_SEPOLIA_USDC_CANDIDATE,
    purchaseContract: null,
    primaryRpc: null,
    secondaryRpc: null,
    treasuryWallet: null,
    signer: "NOT_CONFIGURED",
    fundingVerifiedPermitted: false,
    accountingRecognitionPermitted: false,
    ignoredSecretNames,
  };
}

export function assertPilotChainStaysClosed(config: PilotChainConfig): void {
  if (config.ready || config.activation !== "CLOSED") {
    throw new Error("PILOT_CHAIN_CONFIG_UNLOCKED");
  }
  if (config.fundingVerifiedPermitted || config.accountingRecognitionPermitted) {
    throw new Error("PILOT_CHAIN_CONFIG_UNLOCKED");
  }
}
