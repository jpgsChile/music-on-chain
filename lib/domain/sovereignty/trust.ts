/**
 * External trust for export signatures.
 * A commitment is held by the verifier. The public key inside a package is not an anchor.
 * validFrom is inclusive. revokedAt and validUntil are exclusive.
 * Revocation changes current trust. It does not make a previously valid signature invalid.
 */

export type CryptoVerdict = "VALID_SIGNATURE" | "INVALID_SIGNATURE";

export type TrustVerdict = "TRUSTED_SIGNER" | "REVOKED_KEY" | "UNKNOWN_TRUST" | "INVALID_SIGNATURE";

export type KeyCommitment = {
  keyId: string;
  publicKeyHex: string;
  validFrom: string;
  validUntil?: string | null;
  revokedAt?: string | null;
};

export function evaluateKeyTrust(input: {
  cryptographic: CryptoVerdict;
  publicKeyHex: string;
  keyId?: string;
  signedAt: string | null;
  verifiedAt: string;
  commitments: KeyCommitment[];
}): { current: TrustVerdict; historical: TrustVerdict } {
  if (input.cryptographic !== "VALID_SIGNATURE") {
    return { current: "INVALID_SIGNATURE", historical: "INVALID_SIGNATURE" };
  }
  const commitment = input.commitments.find((row) => row.publicKeyHex === input.publicKeyHex);
  if (!commitment) return { current: "UNKNOWN_TRUST", historical: "UNKNOWN_TRUST" };
  return {
    current: trustAt(commitment, input.verifiedAt),
    historical: input.signedAt ? trustAt(commitment, input.signedAt) : "UNKNOWN_TRUST",
  };
}

function trustAt(commitment: KeyCommitment, at: string): TrustVerdict {
  if (at < commitment.validFrom) return "UNKNOWN_TRUST";
  if (commitment.validUntil && at >= commitment.validUntil) return "UNKNOWN_TRUST";
  if (commitment.revokedAt && at >= commitment.revokedAt) return "REVOKED_KEY";
  return "TRUSTED_SIGNER";
}
