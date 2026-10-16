import { describe, expect, it } from "vitest";
import { getAddress, keccak256, toBytes } from "viem";
import { evaluateBaseSepoliaFinality } from "./finality/policy";
import {
  buildExpected,
  buildPurchaseBundle,
  buildVerifyInput,
  encodeTransferLog,
  FIXTURE_CONTRACT,
  FIXTURE_TOKEN,
} from "./fixtures";
import {
  createEmptyMockRpcState,
  createMockPaymentRpc,
  seedMockBlock,
  seedMockChain,
  seedMockCode,
} from "./rpc/mock";
import { verifyAtomicPurchaseEvidence } from "./verify";

describe("PAY-002D foundation adversarial surface", () => {
  it("rejects forged contract bytecode fingerprint against an unexpected seed", async () => {
    const state = createEmptyMockRpcState();
    seedMockCode(state, FIXTURE_CONTRACT, "0xdead");
    const rpc = createMockPaymentRpc("bytecode", state);
    const code = await rpc.getContractCode(FIXTURE_CONTRACT);
    expect(code?.bytecode).toBe("0xdead");
    expect(code?.bytecodeFingerprint).not.toBe(
      (await (async () => {
        seedMockCode(state, FIXTURE_CONTRACT, "0x6000");
        return (await rpc.getContractCode(FIXTURE_CONTRACT))?.bytecodeFingerprint;
      })()),
    );
  });

  it("keeps interleaved multi-purchase attribution deterministic", () => {
    const first = buildPurchaseBundle({
      expected: buildExpected({ orderId: keccak256(toBytes("foundation-a")) }),
      startLogIndex: 0,
    });
    const noise = encodeTransferLog({
      token: FIXTURE_TOKEN,
      from: getAddress("0x0000000000000000000000000000000000000F01"),
      to: getAddress("0x0000000000000000000000000000000000000F02"),
      amount: 9n,
      logIndex: 0,
    });
    const second = buildPurchaseBundle({
      expected: buildExpected({ orderId: keccak256(toBytes("foundation-b")) }),
      startLogIndex: first.purchaseEventLogIndex + 1,
      noiseAfter: [noise],
    });
    const logs = [...first.logs, ...second.logs];
    const a = verifyAtomicPurchaseEvidence(
      buildVerifyInput({ bundle: first, logs, receipt: first.receipt }),
    );
    const b = verifyAtomicPurchaseEvidence(
      buildVerifyInput({
        expected: second.expected,
        logs,
        receipt: first.receipt,
        purchaseEventLogIndex: second.purchaseEventLogIndex,
      }),
    );
    expect(a.verdict).toBe("EVIDENCE_VALID");
    expect(b.verdict).toBe("EVIDENCE_VALID");
  });

  it("does not confirm finality when a malicious mock flips the tip hash", async () => {
    const hashFor = (n: bigint) => keccak256(toBytes(`adv-${n}`));
    const stateA = createEmptyMockRpcState();
    const stateB = createEmptyMockRpcState();
    seedMockChain(stateA, 1n, 9n, hashFor);
    seedMockChain(stateB, 1n, 9n, hashFor);
    seedMockBlock(stateB, {
      number: 9n,
      hash: keccak256(toBytes("malicious-tip")),
      parentHash: hashFor(8n),
    });
    stateA.finalizedTip = 9n;
    stateB.finalizedTip = 9n;
    const result = await evaluateBaseSepoliaFinality({
      observedBlockNumber: 3n,
      observedBlockHash: hashFor(3n),
      sourceA: createMockPaymentRpc("honest", stateA, {
        operatorId: "op-honest",
        endpointId: "honest",
      }),
      sourceB: createMockPaymentRpc("malicious", stateB, {
        operatorId: "op-malicious",
        endpointId: "malicious",
      }),
    });
    expect(result.status).toBe("FINALITY_CONFLICT");
    expect(result.reasonCode).toBe("FINALIZED_TIP_DISAGREES");
  });
});
