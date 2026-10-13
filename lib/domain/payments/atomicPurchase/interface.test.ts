import { encodeAbiParameters, getAddress, keccak256, toBytes, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { hashRecipientLines, type PurchaseAuthorization, type RecipientLine } from "./eip712";
import {
  atomicPurchaseExecutedTopics,
  decodeAtomicPurchaseExecuted,
  decodePurchaseCall,
  encodePurchaseCall,
  mocAtomicPurchaseAbi,
} from "./interface";

const payer = getAddress("0x00000000000000000000000000000000000000B1");
const token = getAddress("0x00000000000000000000000000000000000000C1");
const rows: RecipientLine[] = [
  { account: getAddress("0x0000000000000000000000000000000000001000"), amount: 16_000_000n },
];
const authorization: PurchaseAuthorization = {
  orderId: keccak256(toBytes("order")),
  snapshotHash: keccak256(toBytes("snapshot")),
  payer,
  token,
  grossAmount: 16_000_000n,
  expiresAt: 1_700_000_000n,
  recipientsHash: hashRecipientLines(rows),
  policyVersion: 2,
  policyIdHash: keccak256(toBytes("moc-product-fee-v2")),
};

describe("atomic purchase ABI interface", () => {
  it("round-trips purchase calldata without a signer or a network", () => {
    const data = encodePurchaseCall({
      authorization,
      recipients: rows,
      v: 27,
      r: `0x${"11".repeat(32)}`,
      s: `0x${"22".repeat(32)}`,
    });
    const decoded = decodePurchaseCall(data);
    expect(decoded.functionName).toBe("purchase");
    const args = decoded.args as readonly [
      PurchaseAuthorization,
      readonly RecipientLine[],
      number,
      Hex,
      Hex,
    ];
    expect(args[0].orderId).toBe(authorization.orderId);
    expect(args[0].policyVersion).toBe(2);
    expect(args[1][0].amount).toBe(16_000_000n);
    expect(args[2]).toBe(27);
  });

  it("decodes AtomicPurchaseExecuted from indexed topics and data", () => {
    const topics = atomicPurchaseExecutedTopics({
      orderId: authorization.orderId,
      payer,
      token,
    }) as [Hex, Hex, Hex, Hex];
    const data = encodeAbiParameters(
      [
        { type: "bytes32" },
        { type: "uint256" },
        { type: "bytes32" },
        { type: "uint32" },
        { type: "bytes32" },
      ],
      [
        authorization.snapshotHash,
        authorization.grossAmount,
        authorization.recipientsHash,
        authorization.policyVersion,
        authorization.policyIdHash,
      ],
    );
    const decoded = decodeAtomicPurchaseExecuted({ topics, data });
    expect(decoded.eventName).toBe("AtomicPurchaseExecuted");
    const args = decoded.args as unknown as {
      orderId: Hex;
      payer: typeof payer;
      token: typeof token;
      grossAmount: bigint;
      policyVersion: number;
    };
    expect(args.orderId).toBe(authorization.orderId);
    expect(args.payer).toBe(payer);
    expect(args.token).toBe(token);
    expect(args.grossAmount).toBe(authorization.grossAmount);
    expect(args.policyVersion).toBe(2);
  });

  it("exposes constructor, purchase, the event, and the custom errors", () => {
    const names = new Set(mocAtomicPurchaseAbi.flatMap((item) => ("name" in item && item.name ? [item.name] : [])));
    for (const name of [
      "purchase",
      "AtomicPurchaseExecuted",
      "domainSeparator",
      "hashRecipients",
      "structHash",
      "authorizationDigest",
      "AlreadyConsumed",
      "BalanceInvariant",
      "ECDSAInvalidSignature",
    ]) {
      expect(names.has(name)).toBe(true);
    }
    const constructor = mocAtomicPurchaseAbi.find((item) => item.type === "constructor");
    expect(constructor && "inputs" in constructor ? constructor.inputs.map((input) => input.name) : []).toEqual([
      "token_",
      "signer_",
    ]);
  });
});
