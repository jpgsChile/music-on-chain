import { describe, expect, it } from "vitest";
import { getAddress, keccak256, toBytes } from "viem";
import { PaymentRpcError } from "./port";
import {
  createEmptyMockRpcState,
  createMockPaymentRpc,
  seedMockBlock,
  seedMockChain,
  seedMockCode,
  seedMockReceipt,
  seedMockToken,
} from "./mock";

describe("mock payment RPC adapter", () => {
  it("returns seeded receipt, ancestry headers, code, and token metadata without network IO", async () => {
    const state = createEmptyMockRpcState();
    const tx = keccak256(toBytes("rpc-tx"));
    seedMockChain(state, 1n, 10n, (n) => keccak256(toBytes(`n-${n}`)));
    state.finalizedTip = 10n;
    const blockHash = keccak256(toBytes("n-10"));
    seedMockReceipt(state, {
      status: "success",
      transactionHash: tx,
      blockHash,
      blockNumber: 10n,
      logs: [],
    });
    const token = getAddress("0x00000000000000000000000000000000000000C1");
    seedMockToken(state, { address: token, symbol: "USDC", decimals: 6 });
    seedMockCode(state, getAddress("0x0000000000000000000000000000000000000A11"), "0x6000");

    const rpc = createMockPaymentRpc("mock-a", state);
    expect(await rpc.getChainId()).toBe(84532);
    expect((await rpc.getTransactionReceipt(tx))?.blockNumber).toBe(10n);
    expect((await rpc.getFinalizedBlock())?.hash).toBe(blockHash);
    expect((await rpc.getBlockHeaderByHash(blockHash))?.number).toBe(10n);
    expect((await rpc.getTokenMetadata(token))?.decimals).toBe(6);
    expect(rpc.drainTraces?.().length).toBeGreaterThan(0);
  });

  it("classifies provider downtime as retryable", async () => {
    const state = createEmptyMockRpcState();
    state.down = true;
    const rpc = createMockPaymentRpc("mock-down", state);
    await expect(rpc.getChainId()).rejects.toBeInstanceOf(PaymentRpcError);
  });

  it("rejects a wrong chain id", async () => {
    const state = createEmptyMockRpcState(1);
    const rpc = createMockPaymentRpc("mock-wrong", state);
    await expect(rpc.getChainId()).rejects.toMatchObject({ className: "WRONG_CHAIN" });
  });

  it("exposes parentHash links for ancestry walks", async () => {
    const state = createEmptyMockRpcState();
    seedMockBlock(state, {
      number: 1n,
      hash: keccak256(toBytes("1")),
      parentHash: ("0x" + "00".repeat(32)) as `0x${string}`,
    });
    seedMockBlock(state, {
      number: 2n,
      hash: keccak256(toBytes("2")),
      parentHash: keccak256(toBytes("1")),
    });
    const rpc = createMockPaymentRpc("chain", state);
    const tip = await rpc.getBlockHeader(2n);
    const parent = tip ? await rpc.getBlockHeaderByHash(tip.parentHash) : null;
    expect(parent?.number).toBe(1n);
  });
});
