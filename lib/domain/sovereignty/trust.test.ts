import { describe, expect, it } from "vitest";
import { createLocalTestKeyProvider, publicKeyHex } from "./keys";
import { evaluateKeyTrust, type KeyCommitment } from "./trust";

describe("signing trust lifecycle", () => {
  const previous = createLocalTestKeyProvider("previous");
  const next = createLocalTestKeyProvider("next");
  const previousHex = publicKeyHex(previous.publicKey);
  const nextHex = publicKeyHex(next.publicKey);
  const commitments: KeyCommitment[] = [
    {
      keyId: "previous",
      publicKeyHex: previousHex,
      validFrom: "2026-01-01T00:00:00.000Z",
      revokedAt: "2026-06-01T00:00:00.000Z",
    },
    {
      keyId: "next",
      publicKeyHex: nextHex,
      validFrom: "2026-06-01T00:00:00.000Z",
      revokedAt: null,
    },
  ];

  it("keeps a signature valid after the key is revoked", () => {
    const historical = evaluateKeyTrust({
      cryptographic: "VALID_SIGNATURE",
      publicKeyHex: previousHex,
      keyId: "previous",
      signedAt: "2026-03-01T00:00:00.000Z",
      verifiedAt: "2026-10-12T00:00:00.000Z",
      commitments,
    });
    expect(historical.historical).toBe("TRUSTED_SIGNER");
    expect(historical.current).toBe("REVOKED_KEY");
  });

  it("does not treat a signature made after revocation as trusted at that time", () => {
    const late = evaluateKeyTrust({
      cryptographic: "VALID_SIGNATURE",
      publicKeyHex: previousHex,
      keyId: "previous",
      signedAt: "2026-07-01T00:00:00.000Z",
      verifiedAt: "2026-10-12T00:00:00.000Z",
      commitments,
    });
    expect(late.historical).toBe("REVOKED_KEY");
    expect(late.current).toBe("REVOKED_KEY");
  });

  it("trusts the rotated key from its effective date", () => {
    const rotated = evaluateKeyTrust({
      cryptographic: "VALID_SIGNATURE",
      publicKeyHex: nextHex,
      keyId: "next",
      signedAt: "2026-07-01T00:00:00.000Z",
      verifiedAt: "2026-10-12T00:00:00.000Z",
      commitments,
    });
    expect(rotated.historical).toBe("TRUSTED_SIGNER");
    expect(rotated.current).toBe("TRUSTED_SIGNER");
  });

  it("does not turn an invalid signature into a revocation", () => {
    const invalid = evaluateKeyTrust({
      cryptographic: "INVALID_SIGNATURE",
      publicKeyHex: nextHex,
      signedAt: "2026-07-01T00:00:00.000Z",
      verifiedAt: "2026-10-12T00:00:00.000Z",
      commitments,
    });
    expect(invalid.current).toBe("INVALID_SIGNATURE");
    expect(invalid.historical).toBe("INVALID_SIGNATURE");
  });

  it("leaves an unanchored key unknown", () => {
    const stranger = createLocalTestKeyProvider("stranger");
    const unknown = evaluateKeyTrust({
      cryptographic: "VALID_SIGNATURE",
      publicKeyHex: publicKeyHex(stranger.publicKey),
      signedAt: "2026-07-01T00:00:00.000Z",
      verifiedAt: "2026-10-12T00:00:00.000Z",
      commitments,
    });
    expect(unknown.current).toBe("UNKNOWN_TRUST");
    expect(unknown.historical).toBe("UNKNOWN_TRUST");
  });
});
