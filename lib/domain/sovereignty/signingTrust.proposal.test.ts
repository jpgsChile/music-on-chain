import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { buildSovereigntyExport } from "./export";
import { createLocalTestKeyProvider, publicKeyHex } from "./keys";
import { verifySovereigntyPackage } from "./verify";

describe("synthetic institutional signing trust", () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
  });

  it("keeps a historical signature valid after rotation and revocation", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const actorRef = "moc:actor:signing-trust-artist";
    await client.actor.create({ data: { actorRef } });
    const retired = createLocalTestKeyProvider("moc-institution-retired");
    const current = createLocalTestKeyProvider("moc-institution-current");
    const retiredHex = publicKeyHex(retired.publicKey);
    const currentHex = publicKeyHex(current.publicKey);
    const historical = await buildSovereigntyExport(client, {
      actorRef,
      requesterActorRef: actorRef,
      keys: retired,
      now: "2026-01-15T00:00:00.000Z",
    });
    const rotated = await buildSovereigntyExport(client, {
      actorRef,
      requesterActorRef: actorRef,
      keys: current,
      now: "2026-04-01T00:00:00.000Z",
    });
    const commitments = [
      {
        keyId: "moc-institution-retired",
        publicKeyHex: retiredHex,
        validFrom: "2026-01-01T00:00:00.000Z",
        revokedAt: "2026-03-01T00:00:00.000Z",
      },
      {
        keyId: "moc-institution-current",
        publicKeyHex: currentHex,
        validFrom: "2026-03-01T00:00:00.000Z",
      },
    ];
    const historicalReport = verifySovereigntyPackage(historical.files, retiredHex, {
      verifiedAt: "2026-06-01T00:00:00.000Z",
      commitments,
    });
    expect(historicalReport.signature).toBe("VALID_SIGNATURE");
    expect(historicalReport.historicalTrust).toBe("TRUSTED_SIGNER");
    expect(historicalReport.trust).toBe("REVOKED_KEY");
    expect(historicalReport.ok).toBe(false);

    const currentReport = verifySovereigntyPackage(rotated.files, currentHex, {
      verifiedAt: "2026-06-01T00:00:00.000Z",
      commitments,
    });
    expect(currentReport.ok).toBe(true);
    expect(currentReport.trust).toBe("TRUSTED_SIGNER");
    expect(currentReport.historicalTrust).toBe("TRUSTED_SIGNER");

    const mislabeled = verifySovereigntyPackage(historical.files, currentHex, {
      verifiedAt: "2026-06-01T00:00:00.000Z",
      commitments,
    });
    expect(mislabeled.ok).toBe(false);
    expect(mislabeled.errors).toContain("KEY_LABEL_MISMATCH");
  });
});
