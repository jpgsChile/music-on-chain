import { getAddress, keccak256, toBytes, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { hashRecipientLines, type RecipientLine } from "./eip712";
import { attributeAtomicPurchase, logKey, type ObservedTransfer, type PurchaseObservation } from "./settlementMatch";

const CHAIN_ID = 84532;
const TX = keccak256(toBytes("synthetic-tx")) ;
const PURCHASE = getAddress("0x0000000000000000000000000000000000000A11");
const PAYER = getAddress("0x00000000000000000000000000000000000000B1");
const TOKEN = getAddress("0x00000000000000000000000000000000000000C1");
const ORDER = keccak256(toBytes("order"));

function line(index: number, amount: bigint): RecipientLine {
  return {
    account: getAddress(`0x${(0x1000 + index).toString(16).padStart(40, "0")}`),
    amount,
  };
}

function observation(lines: RecipientLine[], gross: bigint): PurchaseObservation {
  return {
    chainId: CHAIN_ID,
    transactionHash: TX,
    purchaseContract: PURCHASE,
    purchaseLogIndex: 20,
    orderId: ORDER,
    payer: PAYER,
    token: TOKEN,
    grossAmount: gross,
    recipientsHash: hashRecipientLines(lines),
  };
}

function transfersFor(lines: RecipientLine[], gross: bigint, extra: ObservedTransfer[] = []): ObservedTransfer[] {
  return [
    { logIndex: 0, token: TOKEN, from: PAYER, to: PURCHASE, amount: gross },
    ...lines.map((row, index) => ({
      logIndex: index + 1,
      token: TOKEN,
      from: PURCHASE,
      to: row.account,
      amount: row.amount,
    })),
    ...extra,
  ];
}

describe("atomic purchase settlement attribution", () => {
  const lines = [line(0, 4_000_000n), line(1, 4_000_000n), line(2, 4_000_000n), line(3, 4_000_000n)];
  const gross = 16_000_000n;

  it("attributes each line to its own transfer and ignores an unrelated transfer", () => {
    const noise: ObservedTransfer = {
      logIndex: 9,
      token: TOKEN,
      from: getAddress("0x00000000000000000000000000000000000000D1"),
      to: getAddress("0x00000000000000000000000000000000000000D2"),
      amount: 1n,
    };
    const result = attributeAtomicPurchase({
      observation: observation(lines, gross),
      transfers: transfersFor(lines, gross, [noise]),
      lines,
      usedKeys: new Set(),
    });
    expect(result).toMatchObject({ ok: true });
    if (!result.ok) return;
    expect(result.lines.map((row) => row.logIndex)).toEqual([1, 2, 3, 4]);
    expect(result.lines.reduce((sum, row) => sum + row.amount, 0n)).toBe(gross);
    expect(result.purchaseLogKey).toBe(logKey(CHAIN_ID, TX, 20));
    expect(result.lines.some((row) => row.logIndex === 9)).toBe(false);
  });

  it("does not accredit the same purchase or the same transfer twice", () => {
    const first = attributeAtomicPurchase({
      observation: observation(lines, gross),
      transfers: transfersFor(lines, gross),
      lines,
      usedKeys: new Set(),
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const used = new Set<string>([first.purchaseKey, first.purchaseLogKey, ...first.lines.map((row) => row.key)]);
    const second = attributeAtomicPurchase({
      observation: observation(lines, gross),
      transfers: transfersFor(lines, gross),
      lines,
      usedKeys: used,
    });
    expect(second).toEqual({ ok: false, reason: "DUPLICATE_PURCHASE" });
  });

  it("treats another log index in the same transaction as a different identity", () => {
    const first = attributeAtomicPurchase({
      observation: observation(lines, gross),
      transfers: transfersFor(lines, gross),
      lines,
      usedKeys: new Set(),
    });
    expect(first.ok).toBe(true);
    if (!first.ok) return;
    const otherObservation = {
      ...observation(lines, gross),
      orderId: keccak256(toBytes("other-order")) as Hex,
      purchaseLogIndex: 21,
    };
    const reusedTransfer = attributeAtomicPurchase({
      observation: otherObservation,
      transfers: transfersFor(lines, gross),
      lines,
      usedKeys: new Set(first.lines.map((row) => row.key)),
    });
    expect(reusedTransfer).toEqual({ ok: false, reason: "MISSING_CREDIT" });
  });

  it("rejects a short credit, a duplicate address, and a sum that is not the gross", () => {
    const short = transfersFor(lines, gross).map((transfer) =>
      transfer.logIndex === 1 ? { ...transfer, amount: transfer.amount - 1n } : transfer,
    );
    expect(
      attributeAtomicPurchase({
        observation: observation(lines, gross),
        transfers: short,
        lines,
        usedKeys: new Set(),
      }).ok,
    ).toBe(false);

    const duplicated = [lines[0], { ...lines[1], account: lines[0].account }];
    expect(
      attributeAtomicPurchase({
        observation: observation(lines, gross),
        transfers: transfersFor(lines, gross),
        lines: duplicated,
        usedKeys: new Set(),
      }),
    ).toMatchObject({ ok: false, reason: "UNORDERED_OR_DUPLICATE" });

    expect(
      attributeAtomicPurchase({
        observation: observation(lines, gross - 1n),
        transfers: transfersFor(lines, gross),
        lines,
        usedKeys: new Set(),
      }),
    ).toMatchObject({ ok: false, reason: "SUM_MISMATCH" });
  });

  it("does not use a transfer whose token or recipient differs", () => {
    const wrongToken = transfersFor(lines, gross).map((transfer) =>
      transfer.logIndex === 0
        ? { ...transfer, token: getAddress("0x00000000000000000000000000000000000000EE") }
        : transfer,
    );
    expect(
      attributeAtomicPurchase({
        observation: observation(lines, gross),
        transfers: wrongToken,
        lines,
        usedKeys: new Set(),
      }),
    ).toMatchObject({ ok: false, reason: "MISSING_PULL" });
  });
});
