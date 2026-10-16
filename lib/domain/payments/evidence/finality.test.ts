import { keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";
import { evaluateFinalityEvidence } from "./finality";
import { FIXTURE_BLOCK, FIXTURE_BLOCK_NUMBER } from "./fixtures";
import type { FinalityEvidence } from "./types";

function baseEvidence(overrides: Partial<FinalityEvidence> = {}): FinalityEvidence {
  return {
    observedBlockNumber: FIXTURE_BLOCK_NUMBER,
    observedBlockHash: FIXTURE_BLOCK,
    finalizedChain: [
      { blockNumber: FIXTURE_BLOCK_NUMBER - 1n, blockHash: keccak256(toBytes("prev")) },
      { blockNumber: FIXTURE_BLOCK_NUMBER, blockHash: FIXTURE_BLOCK },
    ],
    sourceA: { blockNumber: FIXTURE_BLOCK_NUMBER, blockHash: FIXTURE_BLOCK },
    sourceB: { blockNumber: FIXTURE_BLOCK_NUMBER, blockHash: FIXTURE_BLOCK },
    ...overrides,
  };
}

describe("evaluateFinalityEvidence", () => {
  it("confirms finality when the block is finalized and two sources agree", () => {
    const result = evaluateFinalityEvidence(baseEvidence());
    expect(result).toMatchObject({
      status: "FINALITY_CONFIRMED",
      reasonCode: "FINALIZED_AND_AGREED",
    });
  });

  it("returns PENDING when the observed block is after the finalized tip", () => {
    const result = evaluateFinalityEvidence(
      baseEvidence({
        observedBlockNumber: FIXTURE_BLOCK_NUMBER + 10n,
        observedBlockHash: keccak256(toBytes("future")),
        sourceA: {
          blockNumber: FIXTURE_BLOCK_NUMBER + 10n,
          blockHash: keccak256(toBytes("future")),
        },
        sourceB: {
          blockNumber: FIXTURE_BLOCK_NUMBER + 10n,
          blockHash: keccak256(toBytes("future")),
        },
      }),
    );
    expect(result).toMatchObject({
      status: "FINALITY_PENDING",
      reasonCode: "BLOCK_AFTER_FINALIZED_TIP",
    });
  });

  it("returns CONFLICT when two sources disagree", () => {
    const result = evaluateFinalityEvidence(
      baseEvidence({
        sourceB: {
          blockNumber: FIXTURE_BLOCK_NUMBER,
          blockHash: keccak256(toBytes("disagreement")),
        },
      }),
    );
    expect(result).toMatchObject({
      status: "FINALITY_CONFLICT",
      reasonCode: "SOURCES_DISAGREE",
    });
  });

  it("returns CONFLICT when evidence is invalidated (synthetic reorg)", () => {
    const result = evaluateFinalityEvidence(baseEvidence({ invalidated: true }));
    expect(result).toMatchObject({
      status: "FINALITY_CONFLICT",
      reasonCode: "EVIDENCE_INVALIDATED",
    });
  });

  it("returns VALID_EXECUTION when finality evidence is incomplete", () => {
    const result = evaluateFinalityEvidence(
      baseEvidence({
        finalizedChain: undefined as unknown as FinalityEvidence["finalizedChain"],
      }),
    );
    expect(result).toMatchObject({
      status: "VALID_EXECUTION",
      reasonCode: "FINALITY_EVIDENCE_INCOMPLETE",
    });
  });

  it("does not invent a confirmed state from a single agreeing source and an empty chain", () => {
    const result = evaluateFinalityEvidence(
      baseEvidence({
        finalizedChain: [],
      }),
    );
    expect(result.status).toBe("FINALITY_PENDING");
    expect(result.status).not.toBe("FINALITY_CONFIRMED");
  });
});
