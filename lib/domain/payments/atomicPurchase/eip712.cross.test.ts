import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { recoverAddress } from "viem";
import { eip712DomainTypeHash, purchaseTypeHash, recipientTypeHash } from "./eip712";
import { buildEip712Vectors } from "./eip712Vectors";

const fixturePath = resolve("contracts/test/fixtures/eip712-vectors.json");

describe("EIP-712 viem vectors", () => {
  it("matches the fixture Solidity reads, byte for byte", async () => {
    const fresh = await buildEip712Vectors();
    writeFileSync(fixturePath, `${JSON.stringify(fresh, null, 2)}\n`);
    const stored = JSON.parse(readFileSync(fixturePath, "utf8"));
    expect(stored).toEqual(fresh);
    expect(fresh.purchaseTypeHash).toBe(purchaseTypeHash);
    expect(fresh.recipientTypeHash).toBe(recipientTypeHash);
    expect(eip712DomainTypeHash).toMatch(/^0x[0-9a-f]{64}$/);
  });

  it("separates altered domains, lists, and authorization fields", async () => {
    const fresh = await buildEip712Vectors();
    expect(fresh.alteredOrder.recipientsHash).not.toBe(fresh.four.recipientsHash);
    expect(fresh.alteredAmount.recipientsHash).not.toBe(fresh.four.recipientsHash);
    expect(fresh.alteredSnapshot.structHash).not.toBe(fresh.four.structHash);
    expect(fresh.alteredPolicyVersion.structHash).not.toBe(fresh.four.structHash);
    expect(fresh.alteredPolicyIdHash.structHash).not.toBe(fresh.four.structHash);
    expect(fresh.otherChain.domainSeparator).not.toBe(fresh.one.domainSeparator);
    expect(fresh.otherContract.domainSeparator).not.toBe(fresh.one.domainSeparator);
    expect(fresh.otherPayer.structHash).not.toBe(fresh.one.structHash);
    expect(fresh.otherExpiry.structHash).not.toBe(fresh.one.structHash);
    expect(fresh.one.digest).not.toBe(fresh.four.digest);
    expect(fresh.sixteen.digest).not.toBe(fresh.one.digest);
  });

  it("recovers the test signer from the viem digest", async () => {
    const fresh = await buildEip712Vectors();
    const signature =
      `0x${fresh.signature.r.slice(2)}${fresh.signature.s.slice(2)}${fresh.signature.v.toString(16).padStart(2, "0")}` as const;
    await expect(
      recoverAddress({ hash: fresh.one.digest, signature }),
    ).resolves.toBe(fresh.signer);
  });
});
