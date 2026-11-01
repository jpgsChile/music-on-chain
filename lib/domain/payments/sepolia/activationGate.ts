/**
 * Declarative flags never open Base Sepolia checkout.
 * This build does not permit a live submission, funding verification, or accounting recognition.
 */

export const SEPOLIA_FLAG_NAMES = [
  "MOC_BASE_SEPOLIA_CHECKOUT_ENABLED",
  "MOC_BASE_SEPOLIA_CONTRACT_VERIFIED",
  "MOC_BASE_SEPOLIA_RPC_QUORUM_READY",
  "MOC_BASE_SEPOLIA_SIGNER_READY",
  "MOC_BASE_SEPOLIA_ACCOUNTING_ENABLED",
] as const;

export type SepoliaFlagName = (typeof SEPOLIA_FLAG_NAMES)[number];

export type RuntimeProofs = {
  contractBytecodeMatchesAllowlist: boolean;
  independentOperators: boolean;
  signerCustodyOutsideBrowserAndDatabase: boolean;
  tokenDecimals: number | null;
  chainId: number | null;
  implementationBytecodeHashedSeparately: boolean;
};

export const EMPTY_RUNTIME_PROOFS: RuntimeProofs = {
  contractBytecodeMatchesAllowlist: false,
  independentOperators: false,
  signerCustodyOutsideBrowserAndDatabase: false,
  tokenDecimals: null,
  chainId: null,
  implementationBytecodeHashedSeparately: false,
};

export type ActivationDecision = {
  ready: false;
  liveSubmissionPermitted: false;
  fundingVerifiedPermitted: false;
  accountingRecognitionPermitted: false;
  declarativeFlagsAreNotSufficient: true;
  checkoutStatus: "BLOCKED";
  accessGranted: false;
  transactionHash: null;
  reasons: string[];
  declared: Record<SepoliaFlagName, boolean>;
};

function declaredTrue(value: string | undefined): boolean {
  return value === "true";
}

export function evaluateSepoliaActivation(
  env: Record<string, string | undefined>,
  proofs: RuntimeProofs = EMPTY_RUNTIME_PROOFS,
): ActivationDecision {
  const declared = {
    MOC_BASE_SEPOLIA_CHECKOUT_ENABLED: declaredTrue(env.MOC_BASE_SEPOLIA_CHECKOUT_ENABLED),
    MOC_BASE_SEPOLIA_CONTRACT_VERIFIED: declaredTrue(env.MOC_BASE_SEPOLIA_CONTRACT_VERIFIED),
    MOC_BASE_SEPOLIA_RPC_QUORUM_READY: declaredTrue(env.MOC_BASE_SEPOLIA_RPC_QUORUM_READY),
    MOC_BASE_SEPOLIA_SIGNER_READY: declaredTrue(env.MOC_BASE_SEPOLIA_SIGNER_READY),
    MOC_BASE_SEPOLIA_ACCOUNTING_ENABLED: declaredTrue(env.MOC_BASE_SEPOLIA_ACCOUNTING_ENABLED),
  };
  const reasons: string[] = ["LIVE_SUBMISSION_BUILD_LOCKED"];
  if (!declared.MOC_BASE_SEPOLIA_CHECKOUT_ENABLED) reasons.push("CHECKOUT_FLAG_CLOSED");
  if (!declared.MOC_BASE_SEPOLIA_CONTRACT_VERIFIED) reasons.push("CONTRACT_FLAG_CLOSED");
  if (!declared.MOC_BASE_SEPOLIA_RPC_QUORUM_READY) reasons.push("RPC_FLAG_CLOSED");
  if (!declared.MOC_BASE_SEPOLIA_SIGNER_READY) reasons.push("SIGNER_FLAG_CLOSED");
  if (declared.MOC_BASE_SEPOLIA_ACCOUNTING_ENABLED) reasons.push("ACCOUNTING_FLAG_REFUSED");
  if (Object.values(declared).some(Boolean)) reasons.push("DECLARATIVE_FLAGS_IGNORED");
  if (!proofs.contractBytecodeMatchesAllowlist) reasons.push("CONTRACT_BYTECODE_NOT_ALLOWLISTED");
  if (!proofs.independentOperators) reasons.push("RPC_OPERATORS_NOT_INDEPENDENT");
  if (!proofs.signerCustodyOutsideBrowserAndDatabase) reasons.push("SIGNER_CUSTODY_ABSENT");
  if (proofs.tokenDecimals !== 6) reasons.push("TOKEN_DECIMALS_UNPROVEN");
  if (proofs.chainId !== 84532) reasons.push("CHAIN_ID_UNPROVEN");
  if (!proofs.implementationBytecodeHashedSeparately) reasons.push("IMPLEMENTATION_IDENTITY_UNPROVEN");

  return {
    ready: false,
    liveSubmissionPermitted: false,
    fundingVerifiedPermitted: false,
    accountingRecognitionPermitted: false,
    declarativeFlagsAreNotSufficient: true,
    checkoutStatus: "BLOCKED",
    accessGranted: false,
    transactionHash: null,
    reasons,
    declared,
  };
}
