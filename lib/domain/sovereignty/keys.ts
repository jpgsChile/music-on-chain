import { generateKeyPairSync, sign, type KeyObject } from "node:crypto";

/**
 * Signing capability for a sovereignty export.
 * The public key shipped inside a package is an identifier, not a trust anchor.
 */
export type SovereigntyKeyProvider = {
  keyId: string;
  publicKey: Uint8Array;
  sign(message: Uint8Array): Uint8Array;
};

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");

/** Local test key. Generated in memory and never written to disk or a registry. */
export function createLocalTestKeyProvider(keyId = "moc-test-ed25519"): SovereigntyKeyProvider {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const raw = rawPublicKey(publicKey);
  return {
    keyId,
    publicKey: raw,
    sign(message: Uint8Array) {
      return sign(null, Buffer.from(message), privateKey);
    },
  };
}

export function rawPublicKey(publicKey: KeyObject): Uint8Array {
  const der = publicKey.export({ format: "der", type: "spki" });
  return Uint8Array.from(der.subarray(der.length - 32));
}

export function publicKeyHex(raw: Uint8Array): string {
  return Buffer.from(raw).toString("hex");
}

export function publicKeyFromHex(hex: string): Uint8Array {
  const raw = Buffer.from(hex, "hex");
  if (raw.length !== 32) throw new Error("INVALID_PUBLIC_KEY");
  return raw;
}

export function ed25519SpkiPrefix(): Buffer {
  return ED25519_SPKI_PREFIX;
}
