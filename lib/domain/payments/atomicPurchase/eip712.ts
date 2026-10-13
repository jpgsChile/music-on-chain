import {
  concat,
  getAddress,
  hashDomain,
  hashStruct,
  hashTypedData,
  keccak256,
  toBytes,
  type Address,
  type Hex,
} from "viem";

/** Domain name fixed by PAY-002A.2. */
export const ATOMIC_PURCHASE_DOMAIN_NAME = "Music On Chain Atomic Purchase";
export const ATOMIC_PURCHASE_DOMAIN_VERSION = "1";

export const PURCHASE_AUTHORIZATION_TYPE =
  "PurchaseAuthorization(bytes32 orderId,bytes32 snapshotHash,address payer,address token,uint256 grossAmount,uint256 expiresAt,bytes32 recipientsHash,uint32 policyVersion,bytes32 policyIdHash)";

export const RECIPIENT_TYPE = "Recipient(address account,uint256 amount)";

export const EIP712_DOMAIN_TYPE =
  "EIP712Domain(string name,string version,uint256 chainId,address verifyingContract)";

export const purchaseTypeHash: Hex = keccak256(toBytes(PURCHASE_AUTHORIZATION_TYPE));
export const recipientTypeHash: Hex = keccak256(toBytes(RECIPIENT_TYPE));
export const eip712DomainTypeHash: Hex = keccak256(toBytes(EIP712_DOMAIN_TYPE));

const domainTypes = {
  EIP712Domain: [
    { name: "name", type: "string" },
    { name: "version", type: "string" },
    { name: "chainId", type: "uint256" },
    { name: "verifyingContract", type: "address" },
  ],
} as const;

const recipientTypes = {
  Recipient: [
    { name: "account", type: "address" },
    { name: "amount", type: "uint256" },
  ],
} as const;

export const purchaseAuthorizationTypes = {
  PurchaseAuthorization: [
    { name: "orderId", type: "bytes32" },
    { name: "snapshotHash", type: "bytes32" },
    { name: "payer", type: "address" },
    { name: "token", type: "address" },
    { name: "grossAmount", type: "uint256" },
    { name: "expiresAt", type: "uint256" },
    { name: "recipientsHash", type: "bytes32" },
    { name: "policyVersion", type: "uint32" },
    { name: "policyIdHash", type: "bytes32" },
  ],
} as const;

export type RecipientLine = {
  account: Address;
  amount: bigint;
};

export type PurchaseAuthorization = {
  orderId: Hex;
  snapshotHash: Hex;
  payer: Address;
  token: Address;
  grossAmount: bigint;
  expiresAt: bigint;
  recipientsHash: Hex;
  policyVersion: number;
  policyIdHash: Hex;
};

export type AtomicPurchaseDomain = {
  chainId: number;
  verifyingContract: Address;
};

/** EIP-712 array hash: keccak256 of the concatenation of each Recipient struct hash. */
export function hashRecipientLines(rows: readonly RecipientLine[]): Hex {
  const parts = rows.map((row) =>
    hashStruct({
      data: { account: getAddress(row.account), amount: row.amount },
      primaryType: "Recipient",
      types: recipientTypes,
    }),
  );
  return keccak256(concat(parts));
}

export function hashPurchaseDomain(domain: AtomicPurchaseDomain): Hex {
  return hashDomain({
    domain: {
      name: ATOMIC_PURCHASE_DOMAIN_NAME,
      version: ATOMIC_PURCHASE_DOMAIN_VERSION,
      chainId: BigInt(domain.chainId),
      verifyingContract: getAddress(domain.verifyingContract),
    },
    types: domainTypes,
  });
}

export function hashPurchaseStruct(authorization: PurchaseAuthorization): Hex {
  return hashStruct({
    data: normalizeAuthorization(authorization),
    primaryType: "PurchaseAuthorization",
    types: purchaseAuthorizationTypes,
  });
}

export function hashPurchaseDigest(
  domain: AtomicPurchaseDomain,
  authorization: PurchaseAuthorization,
): Hex {
  return hashTypedData({
    domain: {
      name: ATOMIC_PURCHASE_DOMAIN_NAME,
      version: ATOMIC_PURCHASE_DOMAIN_VERSION,
      chainId: BigInt(domain.chainId),
      verifyingContract: getAddress(domain.verifyingContract),
    },
    types: purchaseAuthorizationTypes,
    primaryType: "PurchaseAuthorization",
    message: normalizeAuthorization(authorization),
  });
}

/** Typed data ready for a later signer. This module does not hold a key and does not sign. */
export function preparePurchaseTypedData(
  domain: AtomicPurchaseDomain,
  authorization: PurchaseAuthorization,
) {
  return {
    domain: {
      name: ATOMIC_PURCHASE_DOMAIN_NAME,
      version: ATOMIC_PURCHASE_DOMAIN_VERSION,
      chainId: BigInt(domain.chainId),
      verifyingContract: getAddress(domain.verifyingContract),
    },
    types: purchaseAuthorizationTypes,
    primaryType: "PurchaseAuthorization" as const,
    message: normalizeAuthorization(authorization),
  };
}

function normalizeAuthorization(authorization: PurchaseAuthorization) {
  return {
    orderId: authorization.orderId,
    snapshotHash: authorization.snapshotHash,
    payer: getAddress(authorization.payer),
    token: getAddress(authorization.token),
    grossAmount: authorization.grossAmount,
    expiresAt: authorization.expiresAt,
    recipientsHash: authorization.recipientsHash,
    policyVersion: authorization.policyVersion,
    policyIdHash: authorization.policyIdHash,
  };
}
