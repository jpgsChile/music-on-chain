import { createHash } from "node:crypto";
import { getAddress, type Address, type Hex } from "viem";
import { AUTHORIZED_CHAIN_ID } from "../types";
import {
  PaymentRpcError,
  type PaymentRpcPort,
  type RetrievedBlockHeader,
  type RetrievedContractCode,
  type RetrievedReceipt,
  type RetrievedTokenMetadata,
  type RpcOperatorIdentity,
  type RpcQueryTrace,
} from "./port";

export type MockRpcState = {
  chainId: number;
  receipts: Map<string, RetrievedReceipt>;
  blocksByNumber: Map<string, RetrievedBlockHeader>;
  blocksByHash: Map<string, RetrievedBlockHeader>;
  finalizedTip: bigint | null;
  codes: Map<string, RetrievedContractCode>;
  tokens: Map<string, RetrievedTokenMetadata>;
  failNext?: PaymentRpcError["className"];
  down?: boolean;
  traces: RpcQueryTrace[];
};

export function createEmptyMockRpcState(chainId = AUTHORIZED_CHAIN_ID): MockRpcState {
  return {
    chainId,
    receipts: new Map(),
    blocksByNumber: new Map(),
    blocksByHash: new Map(),
    finalizedTip: null,
    codes: new Map(),
    tokens: new Map(),
    traces: [],
  };
}

function fingerprint(bytecode: Hex): string {
  return createHash("sha256").update(bytecode.toLowerCase()).digest("hex");
}

/**
 * Deterministic mock RPC. Never opens a network socket.
 */
export function createMockPaymentRpc(
  providerId: string,
  state: MockRpcState,
  operator: RpcOperatorIdentity = { operatorId: providerId, endpointId: providerId },
): PaymentRpcPort {
  function trace(method: string, ok: boolean, errorClass?: PaymentRpcError["className"]) {
    state.traces.push({
      providerId,
      operatorId: operator.operatorId,
      method,
      at: new Date(0).toISOString(),
      ok,
      errorClass,
    });
  }

  async function guard<T>(method: string, run: () => T | Promise<T>): Promise<T> {
    if (state.down) {
      trace(method, false, "PROVIDER_UNAVAILABLE");
      throw new PaymentRpcError("PROVIDER_UNAVAILABLE", `${providerId} down`, true);
    }
    if (state.failNext) {
      const className = state.failNext;
      state.failNext = undefined;
      trace(method, false, className);
      throw new PaymentRpcError(className, `${providerId} ${className}`, className !== "WRONG_CHAIN");
    }
    const value = await run();
    trace(method, true);
    return value;
  }

  return {
    providerId,
    operator,
    async getChainId() {
      return guard("getChainId", async () => {
        if (state.chainId !== AUTHORIZED_CHAIN_ID) {
          throw new PaymentRpcError("WRONG_CHAIN", `chain ${state.chainId}`, false);
        }
        return state.chainId;
      });
    },
    async getTransactionReceipt(txHash) {
      return guard(
        "getTransactionReceipt",
        async () => state.receipts.get(txHash.toLowerCase()) ?? null,
      );
    },
    async getBlockHeader(blockNumber) {
      return guard(
        "getBlockHeader",
        async () => state.blocksByNumber.get(blockNumber.toString()) ?? null,
      );
    },
    async getBlockHeaderByHash(blockHash) {
      return guard(
        "getBlockHeaderByHash",
        async () => state.blocksByHash.get(blockHash.toLowerCase()) ?? null,
      );
    },
    async getFinalizedBlock() {
      return guard("getFinalizedBlock", async () => {
        if (state.finalizedTip === null) return null;
        return state.blocksByNumber.get(state.finalizedTip.toString()) ?? null;
      });
    },
    async getContractCode(address) {
      return guard(
        "getContractCode",
        async () => state.codes.get(getAddress(address).toLowerCase()) ?? null,
      );
    },
    async getTokenMetadata(address) {
      return guard(
        "getTokenMetadata",
        async () => state.tokens.get(getAddress(address).toLowerCase()) ?? null,
      );
    },
    drainTraces() {
      const out = [...state.traces];
      state.traces.length = 0;
      return out;
    },
  };
}

export function seedMockBlock(state: MockRpcState, header: RetrievedBlockHeader): void {
  state.blocksByNumber.set(header.number.toString(), header);
  state.blocksByHash.set(header.hash.toLowerCase(), header);
}

export function seedMockReceipt(state: MockRpcState, receipt: RetrievedReceipt): void {
  state.receipts.set(receipt.transactionHash.toLowerCase(), {
    ...receipt,
    transactionHash: receipt.transactionHash.toLowerCase() as Hex,
    blockHash: receipt.blockHash.toLowerCase() as Hex,
  });
}

export function seedMockCode(state: MockRpcState, address: Address, bytecode: Hex): void {
  const normalized = getAddress(address).toLowerCase();
  state.codes.set(normalized, {
    address: getAddress(address),
    bytecode,
    bytecodeFingerprint: fingerprint(bytecode),
  });
}

export function seedMockToken(state: MockRpcState, meta: RetrievedTokenMetadata): void {
  state.tokens.set(getAddress(meta.address).toLowerCase(), {
    ...meta,
    address: getAddress(meta.address),
  });
}

/** Seeds a linear parentHash chain from `from` inclusive to `to` inclusive. */
export function seedMockChain(
  state: MockRpcState,
  from: bigint,
  to: bigint,
  hashFor: (n: bigint) => Hex,
): void {
  let parent = ("0x" + "00".repeat(32)) as Hex;
  for (let n = from; n <= to; n++) {
    const hash = hashFor(n);
    seedMockBlock(state, { number: n, hash, parentHash: parent });
    parent = hash;
  }
}
