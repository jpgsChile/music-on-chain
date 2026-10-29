import { getAddress, slice, hexToBytes, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import {
  hashPurchaseDigest,
  preparePurchaseTypedData,
  type PurchaseAuthorization,
} from "@/lib/domain/payments/atomicPurchase/eip712";
import { BASE_MAINNET_CHAIN_ID } from "@/lib/domain/economics/execution/base/sepoliaGuard";
import type { PilotOrder } from "./order";

export function buildPurchaseAuthorization(order: PilotOrder, payer: Address): PurchaseAuthorization {
  if (order.status !== "OPEN") throw new Error("ORDER_NOT_OPEN");
  if (order.quote.chainId === BASE_MAINNET_CHAIN_ID) throw new Error("MAINNET_FORBIDDEN");
  return {
    orderId: order.orderId,
    snapshotHash: order.snapshotHash,
    payer: getAddress(payer),
    token: getAddress(order.quote.token),
    grossAmount: order.gross,
    expiresAt: order.expiresAt,
    recipientsHash: order.recipientsHash,
    policyVersion: order.quote.policy.version,
    policyIdHash: order.policyIdHash,
  };
}

/**
 * Signs only with a key the caller generated for this test process.
 * The function does not read the environment and does not accept a production signer.
 */
export async function signWithEphemeralTestSigner(input: {
  signerKind: "ephemeral-test";
  privateKey: Hex;
  chainId: number;
  verifyingContract: Address;
  authorization: PurchaseAuthorization;
}): Promise<{ v: number; r: Hex; s: Hex; signer: Address; digest: Hex }> {
  if (input.signerKind !== "ephemeral-test") throw new Error("SIGNER_NOT_AUTHORIZED");
  if (input.chainId === BASE_MAINNET_CHAIN_ID) throw new Error("MAINNET_FORBIDDEN");
  const account = privateKeyToAccount(input.privateKey);
  const typed = preparePurchaseTypedData(
    { chainId: input.chainId, verifyingContract: getAddress(input.verifyingContract) },
    input.authorization,
  );
  const signature = await account.signTypedData(typed);
  const parts = splitSignature(signature);
  return {
    ...parts,
    signer: account.address,
    digest: hashPurchaseDigest(
      { chainId: input.chainId, verifyingContract: getAddress(input.verifyingContract) },
      input.authorization,
    ),
  };
}

export function splitSignature(signature: Hex): { v: number; r: Hex; s: Hex } {
  const bytes = hexToBytes(signature);
  if (bytes.length !== 65) throw new Error("BAD_SIGNATURE_LENGTH");
  let v = bytes[64] ?? 0;
  if (v < 27) v += 27;
  if (v !== 27 && v !== 28) throw new Error("BAD_SIGNATURE_V");
  return { v, r: slice(signature, 0, 32), s: slice(signature, 32, 64) };
}
