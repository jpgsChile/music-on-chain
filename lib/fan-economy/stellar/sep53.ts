import { hash, Keypair } from "@stellar/stellar-sdk";

/** SEP-53 prefix applied once, before a single SHA-256. */
export const SEP53_PREFIX = "Stellar Signed Message:\n";

export function sep53MessageDigest(message: string): Buffer {
  const prefixed = Buffer.concat([
    Buffer.from(SEP53_PREFIX, "utf8"),
    Buffer.from(message, "utf8"),
  ]);
  return Buffer.from(hash(prefixed));
}

export function sep53DigestHex(message: string): `0x${string}` {
  return `0x${sep53MessageDigest(message).toString("hex")}`;
}

export function signatureBytes(signature: string): Buffer | null {
  const trimmed = signature.trim();
  try {
    if (trimmed.startsWith("0x") || trimmed.startsWith("0X")) {
      const hex = trimmed.slice(2);
      if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) return null;
      return Buffer.from(hex, "hex");
    }
    const base64 = trimmed.replace(/-/g, "+").replace(/_/g, "/");
    return Buffer.from(base64, "base64");
  } catch {
    return null;
  }
}

/** Verify the exact SEP-53 digest. The digest is not hashed again. */
export function verifySep53Signature(input: {
  message: string;
  signature: string;
  publicAddress: string;
}): boolean {
  try {
    const keypair = Keypair.fromPublicKey(input.publicAddress);
    const signature = signatureBytes(input.signature);
    if (!signature || signature.length !== 64) return false;
    return keypair.verify(sep53MessageDigest(input.message), signature);
  } catch {
    return false;
  }
}
