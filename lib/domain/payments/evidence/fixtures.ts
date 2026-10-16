import {
  encodeAbiParameters,
  encodeEventTopics,
  erc20Abi,
  getAddress,
  keccak256,
  toBytes,
  type Address,
  type Hex,
} from "viem";
import { hashRecipientLines, type RecipientLine } from "../atomicPurchase/eip712";
import { atomicPurchaseExecutedTopics } from "../atomicPurchase/interface";
import type {
  ExpectedPurchase,
  SyntheticLog,
  SyntheticReceipt,
  VerifyAtomicPurchaseEvidenceInput,
} from "./types";

export const FIXTURE_CHAIN_ID = 84532;
export const FIXTURE_CONTRACT = getAddress("0x0000000000000000000000000000000000000A11");
export const FIXTURE_PAYER = getAddress("0x00000000000000000000000000000000000000B1");
export const FIXTURE_TOKEN = getAddress("0x00000000000000000000000000000000000000C1");
export const FIXTURE_TX = keccak256(toBytes("moc-pay-002d1-tx"));
export const FIXTURE_BLOCK = keccak256(toBytes("moc-pay-002d1-block"));
export const FIXTURE_BLOCK_NUMBER = 1_000_000n;

export function fixtureRecipient(index: number, amount: bigint): RecipientLine {
  return {
    account: getAddress(`0x${(0x1000 + index).toString(16).padStart(40, "0")}`),
    amount,
  };
}

export function defaultRecipients(count = 4, gross = 16_000_000n): RecipientLine[] {
  const base = gross / BigInt(count);
  const rows: RecipientLine[] = [];
  let allocated = 0n;
  for (let i = 0; i < count; i++) {
    const amount = i === count - 1 ? gross - allocated : base;
    rows.push(fixtureRecipient(i, amount));
    allocated += amount;
  }
  return rows;
}

export function buildExpected(overrides: Partial<ExpectedPurchase> = {}): ExpectedPurchase {
  const recipients = overrides.recipients ?? defaultRecipients();
  const grossAmount =
    overrides.grossAmount ?? recipients.reduce((sum, row) => sum + row.amount, 0n);
  const recipientsHash = overrides.recipientsHash ?? hashRecipientLines(recipients);
  return {
    orderId: overrides.orderId ?? keccak256(toBytes("order-1")),
    snapshotHash: overrides.snapshotHash ?? keccak256(toBytes("snapshot-1")),
    payer: overrides.payer ?? FIXTURE_PAYER,
    token: overrides.token ?? FIXTURE_TOKEN,
    grossAmount,
    recipientsHash,
    policyVersion: overrides.policyVersion ?? 2,
    policyIdHash: overrides.policyIdHash ?? keccak256(toBytes("moc-product-fee-v2")),
    recipients,
  };
}

export function encodeTransferLog(input: {
  token: Address;
  from: Address;
  to: Address;
  amount: bigint;
  logIndex: number;
  transactionHash?: Hex;
  blockHash?: Hex;
  blockNumber?: bigint;
}): SyntheticLog {
  const topics = encodeEventTopics({
    abi: erc20Abi,
    eventName: "Transfer",
    args: { from: input.from, to: input.to },
  }) as [Hex, ...Hex[]];
  const data = encodeAbiParameters([{ type: "uint256" }], [input.amount]);
  return {
    address: getAddress(input.token),
    topics,
    data,
    logIndex: input.logIndex,
    transactionHash: input.transactionHash ?? FIXTURE_TX,
    blockHash: input.blockHash ?? FIXTURE_BLOCK,
    blockNumber: input.blockNumber ?? FIXTURE_BLOCK_NUMBER,
  };
}

export function encodePurchaseLog(input: {
  contract: Address;
  expected: ExpectedPurchase;
  logIndex: number;
  transactionHash?: Hex;
  blockHash?: Hex;
  blockNumber?: bigint;
}): SyntheticLog {
  const topics = atomicPurchaseExecutedTopics({
    orderId: input.expected.orderId,
    payer: input.expected.payer,
    token: input.expected.token,
  }) as [Hex, ...Hex[]];
  const data = encodeAbiParameters(
    [
      { type: "bytes32" },
      { type: "uint256" },
      { type: "bytes32" },
      { type: "uint32" },
      { type: "bytes32" },
    ],
    [
      input.expected.snapshotHash,
      input.expected.grossAmount,
      input.expected.recipientsHash,
      input.expected.policyVersion,
      input.expected.policyIdHash,
    ],
  );
  return {
    address: getAddress(input.contract),
    topics,
    data,
    logIndex: input.logIndex,
    transactionHash: input.transactionHash ?? FIXTURE_TX,
    blockHash: input.blockHash ?? FIXTURE_BLOCK,
    blockNumber: input.blockNumber ?? FIXTURE_BLOCK_NUMBER,
  };
}

/**
 * Builds a canonical window: pull, credits..., purchase event.
 * Matches contract emission order (transfers before AtomicPurchaseExecuted).
 */
export function buildPurchaseBundle(input: {
  expected?: ExpectedPurchase;
  contract?: Address;
  startLogIndex?: number;
  extraTransfers?: SyntheticLog[];
  noiseAfter?: SyntheticLog[];
}): {
  expected: ExpectedPurchase;
  logs: SyntheticLog[];
  purchaseEventLogIndex: number;
  receipt: SyntheticReceipt;
} {
  const expected = input.expected ?? buildExpected();
  const contract = input.contract ?? FIXTURE_CONTRACT;
  let index = input.startLogIndex ?? 0;
  const logs: SyntheticLog[] = [];

  logs.push(
    encodeTransferLog({
      token: expected.token,
      from: expected.payer,
      to: contract,
      amount: expected.grossAmount,
      logIndex: index++,
    }),
  );
  for (const row of expected.recipients) {
    logs.push(
      encodeTransferLog({
        token: expected.token,
        from: contract,
        to: row.account,
        amount: row.amount,
        logIndex: index++,
      }),
    );
  }
  if (input.extraTransfers) {
    for (const transfer of input.extraTransfers) {
      logs.push({ ...transfer, logIndex: index++ });
    }
  }
  const purchaseEventLogIndex = index;
  logs.push(
    encodePurchaseLog({
      contract,
      expected,
      logIndex: purchaseEventLogIndex,
    }),
  );
  if (input.noiseAfter) {
    for (const noise of input.noiseAfter) {
      index++;
      logs.push({ ...noise, logIndex: index });
    }
  }

  return {
    expected,
    logs,
    purchaseEventLogIndex,
    receipt: {
      status: "success",
      transactionHash: FIXTURE_TX,
      blockHash: FIXTURE_BLOCK,
      blockNumber: FIXTURE_BLOCK_NUMBER,
    },
  };
}

export function buildVerifyInput(
  overrides: Partial<VerifyAtomicPurchaseEvidenceInput> & {
    bundle?: ReturnType<typeof buildPurchaseBundle>;
  } = {},
): VerifyAtomicPurchaseEvidenceInput {
  const bundle = overrides.bundle ?? buildPurchaseBundle({});
  return {
    expected: overrides.expected ?? bundle.expected,
    authorizedContract: overrides.authorizedContract ?? FIXTURE_CONTRACT,
    expectedChainId: overrides.expectedChainId ?? FIXTURE_CHAIN_ID,
    expectedToken: overrides.expectedToken ?? FIXTURE_TOKEN,
    receipt: overrides.receipt ?? bundle.receipt,
    logs: overrides.logs ?? bundle.logs,
    purchaseEventLogIndex: overrides.purchaseEventLogIndex ?? bundle.purchaseEventLogIndex,
    usedKeys: overrides.usedKeys,
  };
}
