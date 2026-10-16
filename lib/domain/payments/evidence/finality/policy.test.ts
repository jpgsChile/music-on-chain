import { describe, expect, it } from "vitest";
import { keccak256, toBytes, type Hex } from "viem";
import {
  createEmptyMockRpcState,
  createMockPaymentRpc,
  seedMockBlock,
  seedMockChain,
} from "../rpc/mock";
import { evaluateBaseSepoliaFinality } from "./policy";

function hashAt(n: bigint): Hex {
  return keccak256(toBytes(`block-${n.toString()}`));
}

function twinLinear(from: bigint, tip: bigint, purchase: bigint) {
  const stateA = createEmptyMockRpcState();
  const stateB = createEmptyMockRpcState();
  for (const state of [stateA, stateB]) {
    seedMockChain(state, from, tip, hashAt);
    state.finalizedTip = tip;
  }
  return {
    sourceA: createMockPaymentRpc("a", stateA, { operatorId: "op-a", endpointId: "a" }),
    sourceB: createMockPaymentRpc("b", stateB, { operatorId: "op-b", endpointId: "b" }),
    stateA,
    stateB,
    purchaseHash: hashAt(purchase),
  };
}

describe("Base Sepolia finality ancestry policy", () => {
  it("confirms only when parentHash ancestry reaches the purchase block", async () => {
    const { sourceA, sourceB, purchaseHash } = twinLinear(1n, 5n, 3n);
    const result = await evaluateBaseSepoliaFinality({
      observedBlockNumber: 3n,
      observedBlockHash: purchaseHash,
      sourceA,
      sourceB,
    });
    expect(result).toMatchObject({
      status: "FINALITY_CONFIRMED",
      reasonCode: "ANCESTRY_VERIFIED",
      stage: "FINALIZED",
    });
    expect(result.ancestryDepth).toBe(2);
  });

  it("does not confirm on height alone when ancestry is broken", async () => {
    const { sourceA, sourceB, stateB, purchaseHash } = twinLinear(1n, 5n, 3n);
    // Orphan: tip still at 5 but parent link from 4 is severed to a foreign hash.
    seedMockBlock(stateB, {
      number: 4n,
      hash: hashAt(4n),
      parentHash: keccak256(toBytes("foreign-parent")),
    });
    seedMockBlock(stateB, {
      number: 99n,
      hash: keccak256(toBytes("foreign-parent")),
      parentHash: keccak256(toBytes("foreign-grand")),
    });
    const result = await evaluateBaseSepoliaFinality({
      observedBlockNumber: 3n,
      observedBlockHash: purchaseHash,
      sourceA,
      sourceB,
    });
    expect(result.status).not.toBe("FINALITY_CONFIRMED");
  });

  it("returns CONFLICT for an orphan purchase hash not on the finalized chain", async () => {
    const { sourceA, sourceB } = twinLinear(1n, 5n, 3n);
    const orphan = keccak256(toBytes("orphan-block"));
    // Seed orphan at height 3 on both, but not linked from tip.
    for (const source of [
      (sourceA as ReturnType<typeof createMockPaymentRpc>).providerId,
    ]) {
      void source;
    }
    const stateA = createEmptyMockRpcState();
    const stateB = createEmptyMockRpcState();
    seedMockChain(stateA, 1n, 5n, hashAt);
    seedMockChain(stateB, 1n, 5n, hashAt);
    stateA.finalizedTip = 5n;
    stateB.finalizedTip = 5n;
    seedMockBlock(stateA, {
      number: 3n,
      hash: orphan,
      parentHash: hashAt(2n),
    });
    seedMockBlock(stateB, {
      number: 3n,
      hash: orphan,
      parentHash: hashAt(2n),
    });
    // Number lookup still returns canonical hashAt(3), not orphan — conflict.
    const result = await evaluateBaseSepoliaFinality({
      observedBlockNumber: 3n,
      observedBlockHash: orphan,
      sourceA: createMockPaymentRpc("a", stateA, { operatorId: "op-a", endpointId: "a" }),
      sourceB: createMockPaymentRpc("b", stateB, { operatorId: "op-b", endpointId: "b" }),
    });
    expect(result.status).toBe("FINALITY_CONFLICT");
    expect(["ORPHAN_BLOCK", "HEIGHT_HASH_INCONSISTENT"]).toContain(result.reasonCode);
  });

  it("returns PENDING when the observed block is after the finalized tip", async () => {
    const { sourceA, sourceB, purchaseHash } = twinLinear(1n, 4n, 5n);
    // purchase at 5, tip at 4 — seed 5 as well for header lookup
    const stateA = createEmptyMockRpcState();
    const stateB = createEmptyMockRpcState();
    seedMockChain(stateA, 1n, 5n, hashAt);
    seedMockChain(stateB, 1n, 5n, hashAt);
    stateA.finalizedTip = 4n;
    stateB.finalizedTip = 4n;
    const result = await evaluateBaseSepoliaFinality({
      observedBlockNumber: 5n,
      observedBlockHash: hashAt(5n),
      sourceA: createMockPaymentRpc("a", stateA, { operatorId: "op-a", endpointId: "a" }),
      sourceB: createMockPaymentRpc("b", stateB, { operatorId: "op-b", endpointId: "b" }),
    });
    expect(result).toMatchObject({
      status: "FINALITY_PENDING",
      reasonCode: "BLOCK_AFTER_FINALIZED_TIP",
    });
    void purchaseHash;
    void sourceA;
    void sourceB;
  });

  it("returns CONFLICT when two sources disagree on the tip", async () => {
    const { sourceA, stateB, purchaseHash } = twinLinear(1n, 5n, 3n);
    seedMockBlock(stateB, {
      number: 5n,
      hash: keccak256(toBytes("evil-tip")),
      parentHash: hashAt(4n),
    });
    stateB.finalizedTip = 5n;
    stateB.blocksByHash.set(keccak256(toBytes("evil-tip")).toLowerCase(), {
      number: 5n,
      hash: keccak256(toBytes("evil-tip")),
      parentHash: hashAt(4n),
    });
    const result = await evaluateBaseSepoliaFinality({
      observedBlockNumber: 3n,
      observedBlockHash: purchaseHash,
      sourceA,
      sourceB: createMockPaymentRpc("b", stateB, { operatorId: "op-b", endpointId: "b" }),
    });
    expect(result.status).toBe("FINALITY_CONFLICT");
  });

  it("returns CONFLICT when both endpoints share the same operator", async () => {
    const stateA = createEmptyMockRpcState();
    const stateB = createEmptyMockRpcState();
    seedMockChain(stateA, 1n, 3n, hashAt);
    seedMockChain(stateB, 1n, 3n, hashAt);
    stateA.finalizedTip = 3n;
    stateB.finalizedTip = 3n;
    const result = await evaluateBaseSepoliaFinality({
      observedBlockNumber: 2n,
      observedBlockHash: hashAt(2n),
      sourceA: createMockPaymentRpc("a1", stateA, { operatorId: "same", endpointId: "a1" }),
      sourceB: createMockPaymentRpc("a2", stateB, { operatorId: "same", endpointId: "a2" }),
    });
    expect(result).toMatchObject({
      status: "FINALITY_CONFLICT",
      reasonCode: "SAME_OPERATOR",
    });
  });

  it("returns PENDING when a provider is down", async () => {
    const { sourceA, stateB, purchaseHash } = twinLinear(1n, 5n, 3n);
    stateB.down = true;
    const result = await evaluateBaseSepoliaFinality({
      observedBlockNumber: 3n,
      observedBlockHash: purchaseHash,
      sourceA,
      sourceB: createMockPaymentRpc("b", stateB, { operatorId: "op-b", endpointId: "b" }),
    });
    expect(result.status).toBe("FINALITY_PENDING");
    expect(result.reasonCode).toBe("PROVIDER_UNAVAILABLE");
  });

  it("returns CONFLICT for correct hash with wrong claimed height", async () => {
    const { sourceA, sourceB, purchaseHash } = twinLinear(1n, 5n, 3n);
    const result = await evaluateBaseSepoliaFinality({
      observedBlockNumber: 4n,
      observedBlockHash: purchaseHash,
      sourceA,
      sourceB,
    });
    expect(result.status).toBe("FINALITY_CONFLICT");
    expect(result.reasonCode).toBe("HASH_HEIGHT_MISMATCH");
  });
});
