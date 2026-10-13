/**
 * Deterministic EIP-712 vectors for the Solidity/TypeScript comparison.
 * The signing key is Foundry's public test scalar 1, not an operational signer.
 */
import { getAddress, keccak256, toBytes, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  hashPurchaseDigest,
  hashPurchaseDomain,
  hashPurchaseStruct,
  hashRecipientLines,
  purchaseTypeHash,
  recipientTypeHash,
  type PurchaseAuthorization,
  type RecipientLine,
} from "./eip712";

export const EIP712_TEST_PRIVATE_KEY =
  "0x0000000000000000000000000000000000000000000000000000000000000001" as const;

const CHAIN_ID = 84532;
const VERIFYING_CONTRACT = getAddress("0x0000000000000000000000000000000000000A11");
const PAYER = getAddress("0x00000000000000000000000000000000000000B1");
const TOKEN = getAddress("0x00000000000000000000000000000000000000C1");
const GROSS = 16_000_000n;
const EXPIRES_AT = 1_700_000_000n;
const ORDER_ID = keccak256(toBytes("pay-002c-order"));
const SNAPSHOT_HASH = keccak256(toBytes("pay-002c-snapshot"));
const POLICY_VERSION = 2;
const POLICY_ID_HASH = keccak256(toBytes("moc-product-fee-v2"));

function lines(count: number): RecipientLine[] {
  const each = GROSS / BigInt(count);
  const dust = GROSS - each * BigInt(count);
  return Array.from({ length: count }, (_, index) => ({
    account: getAddress(`0x${(0x1000 + index).toString(16).padStart(40, "0")}`),
    amount: each + (index + 1 === count ? dust : 0n),
  }));
}

function authorization(
  rows: RecipientLine[],
  patch: Partial<PurchaseAuthorization> = {},
): PurchaseAuthorization {
  return {
    orderId: ORDER_ID,
    snapshotHash: SNAPSHOT_HASH,
    payer: PAYER,
    token: TOKEN,
    grossAmount: GROSS,
    expiresAt: EXPIRES_AT,
    recipientsHash: hashRecipientLines(rows),
    policyVersion: POLICY_VERSION,
    policyIdHash: POLICY_ID_HASH,
    ...patch,
  };
}

function pack(domainChain: number, verifying: Address, auth: PurchaseAuthorization) {
  const domain = { chainId: domainChain, verifyingContract: verifying };
  return {
    recipientsHash: auth.recipientsHash,
    structHash: hashPurchaseStruct(auth),
    domainSeparator: hashPurchaseDomain(domain),
    digest: hashPurchaseDigest(domain, auth),
  };
}

export async function buildEip712Vectors() {
  const oneRows = lines(1);
  const fourRows = lines(4);
  const sixteenRows = lines(16);
  const one = authorization(oneRows);
  const digest = hashPurchaseDigest(
    { chainId: CHAIN_ID, verifyingContract: VERIFYING_CONTRACT },
    one,
  );
  const account = privateKeyToAccount(EIP712_TEST_PRIVATE_KEY);
  const signature = await account.sign({ hash: digest });
  const swapped = [fourRows[1], fourRows[0], ...fourRows.slice(2)];
  const amountAltered = fourRows.map((row, index) =>
    index === fourRows.length - 1 ? { ...row, amount: row.amount + 1n } : row,
  );

  return {
    chainId: CHAIN_ID,
    verifyingContract: VERIFYING_CONTRACT,
    payer: PAYER,
    token: TOKEN,
    gross: Number(GROSS),
    expiresAt: Number(EXPIRES_AT),
    orderId: ORDER_ID,
    snapshotHash: SNAPSHOT_HASH,
    policyVersion: POLICY_VERSION,
    policyIdHash: POLICY_ID_HASH,
    purchaseTypeHash,
    recipientTypeHash,
    signer: account.address,
    signature: {
      v: Number.parseInt(signature.slice(130, 132), 16),
      r: `0x${signature.slice(2, 66)}`,
      s: `0x${signature.slice(66, 130)}`,
    },
    one: pack(CHAIN_ID, VERIFYING_CONTRACT, one),
    four: pack(CHAIN_ID, VERIFYING_CONTRACT, authorization(fourRows)),
    sixteen: pack(CHAIN_ID, VERIFYING_CONTRACT, authorization(sixteenRows)),
    alteredOrder: pack(CHAIN_ID, VERIFYING_CONTRACT, authorization(swapped)),
    alteredAmount: pack(CHAIN_ID, VERIFYING_CONTRACT, authorization(amountAltered)),
    alteredSnapshot: pack(
      CHAIN_ID,
      VERIFYING_CONTRACT,
      authorization(fourRows, { snapshotHash: keccak256(toBytes("changed-snapshot")) }),
    ),
    alteredPolicyVersion: pack(CHAIN_ID, VERIFYING_CONTRACT, authorization(fourRows, { policyVersion: 1 })),
    alteredPolicyIdHash: pack(
      CHAIN_ID,
      VERIFYING_CONTRACT,
      authorization(fourRows, { policyIdHash: keccak256(toBytes("moc-product-fee-v1")) }),
    ),
    otherChain: pack(CHAIN_ID + 1, VERIFYING_CONTRACT, authorization(oneRows)),
    otherContract: pack(
      CHAIN_ID,
      getAddress("0x0000000000000000000000000000000000000A12"),
      authorization(oneRows),
    ),
    otherPayer: pack(
      CHAIN_ID,
      VERIFYING_CONTRACT,
      authorization(oneRows, { payer: getAddress("0x00000000000000000000000000000000000000B2") }),
    ),
    otherExpiry: pack(CHAIN_ID, VERIFYING_CONTRACT, authorization(oneRows, { expiresAt: EXPIRES_AT + 1n })),
  };
}
