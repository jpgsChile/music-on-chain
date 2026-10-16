import type { Address, Hex } from "viem";

export type RpcErrorClass =
  | "TIMEOUT"
  | "RATE_LIMITED"
  | "PROVIDER_UNAVAILABLE"
  | "MALFORMED_RESPONSE"
  | "WRONG_CHAIN"
  | "NOT_FOUND"
  | "CIRCUIT_OPEN"
  | "UNKNOWN";

export class PaymentRpcError extends Error {
  readonly className: RpcErrorClass;
  readonly retryable: boolean;

  constructor(className: RpcErrorClass, message: string, retryable: boolean) {
    super(message);
    this.name = "PaymentRpcError";
    this.className = className;
    this.retryable = retryable;
  }
}

export type RpcTimeoutPolicy = {
  requestMs: number;
  maxRetries: number;
  backoffMs: number;
};

export type RpcRateLimitPolicy = {
  maxRequestsPerSecond: number;
};

export type RpcCircuitBreakerPolicy = {
  failureThreshold: number;
  coolDownMs: number;
};

export type RetrievedReceipt = {
  status: "success" | "reverted";
  transactionHash: Hex;
  blockHash: Hex;
  blockNumber: bigint;
  logs: readonly {
    address: Address;
    topics: [Hex, ...Hex[]];
    data: Hex;
    logIndex: number;
  }[];
};

export type RetrievedBlockHeader = {
  number: bigint;
  hash: Hex;
  parentHash: Hex;
};

export type RetrievedContractCode = {
  address: Address;
  bytecode: Hex;
  /** Future fingerprint policy placeholder. Not a mainnet attestation. */
  bytecodeFingerprint: string;
};

export type RetrievedTokenMetadata = {
  address: Address;
  symbol: string;
  decimals: number;
};

export type RpcOperatorIdentity = {
  /** Logical operator id. Two endpoints may share an operator — finality must use independent operators. */
  operatorId: string;
  endpointId: string;
};

export type RpcQueryTrace = {
  providerId: string;
  operatorId: string;
  method: string;
  at: string;
  ok: boolean;
  errorClass?: RpcErrorClass;
};

/**
 * Infrastructure port for payment evidence recovery.
 * Implementations must not be wired to operational public RPC in this cut.
 */
export type PaymentRpcPort = {
  readonly providerId: string;
  readonly operator: RpcOperatorIdentity;
  getChainId(): Promise<number>;
  getTransactionReceipt(txHash: Hex): Promise<RetrievedReceipt | null>;
  getBlockHeader(blockNumber: bigint): Promise<RetrievedBlockHeader | null>;
  getBlockHeaderByHash(blockHash: Hex): Promise<RetrievedBlockHeader | null>;
  getFinalizedBlock(): Promise<RetrievedBlockHeader | null>;
  getContractCode(address: Address): Promise<RetrievedContractCode | null>;
  getTokenMetadata(address: Address): Promise<RetrievedTokenMetadata | null>;
  drainTraces?(): RpcQueryTrace[];
};

/** Future allowlists — empty until CTO approves addresses. */
export type FutureChainAllowlist = {
  authorizedChainId: 84532;
  tokenAddresses: readonly Address[];
  contractFingerprints: readonly string[];
};

export const EMPTY_FUTURE_ALLOWLIST: FutureChainAllowlist = {
  authorizedChainId: 84532,
  tokenAddresses: [],
  contractFingerprints: [],
};

export const DEFAULT_RPC_TIMEOUT: RpcTimeoutPolicy = {
  requestMs: 5_000,
  maxRetries: 2,
  backoffMs: 250,
};

export const DEFAULT_RPC_RATE_LIMIT: RpcRateLimitPolicy = {
  maxRequestsPerSecond: 10,
};

export const DEFAULT_RPC_CIRCUIT: RpcCircuitBreakerPolicy = {
  failureThreshold: 5,
  coolDownMs: 30_000,
};

/** Distinguishes recovery stages. Authenticated ≠ finalized. */
export type EvidenceRecoveryStage =
  | "RETRIEVED"
  | "AUTHENTICATED"
  | "FINALIZED";
