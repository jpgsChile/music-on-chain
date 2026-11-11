import { keccak256, toBytes, type Hex } from "viem";
import { describe, expect, it } from "vitest";
import { assertProfileBelongsToActor, FIVE_BANDS } from "@/lib/domain/payments/pilot/fiveBands";
import type { ReleaseEconomicsSource } from "@/lib/domain/payments/pilot/publication";
import { buildActivationManifest } from "@/lib/domain/payments/sepolia/activationManifest";
import { prepareBlockedCheckoutHandoff } from "@/lib/domain/payments/sepolia/checkoutHandoff";
import { assertTestnetPolicyClosed } from "@/lib/domain/payments/sepolia/financialPolicy";
import { classifyDatabaseTarget, readMigrationReadiness } from "@/lib/domain/payments/sepolia/migrationReadiness";
import { diagnosePrivyConfig } from "@/lib/domain/payments/sepolia/privyDiagnostic";
import { decideQuorum } from "@/lib/domain/payments/sepolia/quorumCheck";
import { classifyRoleMaterial } from "@/lib/domain/payments/sepolia/roleMaterial";
import { draftSepoliaQuoteFromConsentedRelease } from "@/lib/domain/payments/sepolia/sepoliaDraft";
import { compareUsdcToPin } from "@/lib/domain/payments/sepolia/usdcPin";
import { BASE_SEPOLIA_USDC_OBSERVATION } from "@/lib/domain/payments/sepolia/usdcObservation";
import { GET } from "@/app/api/checkout/base-sepolia/route";

const bytes32 = keccak256(toBytes("pilot-order"));
const privateKey = `0x${"ab".repeat(32)}`;

function consentedSource(): ReleaseEconomicsSource {
  return {
    releaseId: "pub-synthetic-norte",
    workId: "work-norte",
    bandId: "synthetic-norte",
    title: "Pieza sintética",
    artistActorRef: "moc:actor:synthetic-norte",
    priceUsdc: 5,
    protectedAssetId: "cleaver-track-1",
    treasuryActorRef: "moc:actor:treasury-synthetic",
    treasuryWallet: "0x1111111111111111111111111111111111111111",
    participants: [
      {
        actorRef: "moc:actor:synthetic-norte",
        revenueSharePercent: 100,
        wallet: "0x2222222222222222222222222222222222222222",
        invite: { acceptedAt: "2026-10-29T00:00:00.000Z", consentPayloadHash: "synthetic-consent-hash" },
      },
    ],
  };
}

describe("operational readiness before a public testnet purchase", () => {
  it("diagnoses Privy without copying the app id or a secret", () => {
    const secret = "privy-secret-do-not-leak";
    const diagnosis = diagnosePrivyConfig({
      NEXT_PUBLIC_PRIVY_APP_ID: "cldevelopmentappid00001",
      PRIVY_APP_SECRET: secret,
    });
    expect(diagnosis.appId).toBe("PRESENT_UNVERIFIED");
    expect(diagnosis.appSecret).toBe("PRESENT_REDACTED");
    expect(diagnosis.sessionValidated).toBe(false);
    expect(diagnosis.productionAccess).toBe(false);
    expect(diagnosis.cBindCanonChanged).toBe(false);
    expect(JSON.stringify(diagnosis)).not.toContain(secret);
    expect(JSON.stringify(diagnosis)).not.toContain("cldevelopmentappid00001");
    expect(diagnosis.ctoMustProvide).toContain("PRIVY_DEVELOPMENT_APP_ID");
  });

  it("rejects a private key for every role and keeps a public address unverified", () => {
    expect(classifyRoleMaterial("ORDER_SIGNER", privateKey).status).toBe("PRIVATE_KEY_REJECTED");
    expect(JSON.stringify(classifyRoleMaterial("ORDER_SIGNER", privateKey))).not.toContain(privateKey);
    expect(classifyRoleMaterial("MOC_TREASURY", "0x1111111111111111111111111111111111111111").status).toBe(
      "ADDRESS_PRESENT_UNVERIFIED",
    );
    expect(classifyRoleMaterial("DEPLOYER", "legal winner word ".repeat(6)).status).toBe("SECRET_MATERIAL_REJECTED");
  });

  it("fails closed when the USDC implementation changes or a single operator speaks", () => {
    const pin = BASE_SEPOLIA_USDC_OBSERVATION;
    expect(
      compareUsdcToPin({
        chainId: pin.chainId,
        proxy: pin.proxy,
        decimals: pin.decimals,
        implementation: pin.implementation,
        implementationBytecodeSha256: pin.implementationBytecodeSha256,
        sources: 1,
      }).reason,
    ).toBe("SINGLE_SOURCE_MATCHES_PIN");
    expect(
      compareUsdcToPin({
        chainId: pin.chainId,
        proxy: pin.proxy,
        decimals: pin.decimals,
        implementation: pin.implementation,
        implementationBytecodeSha256: "00",
        sources: 2,
      }),
    ).toMatchObject({ matchesPin: false, reason: "IMPLEMENTATION_BYTECODE_CHANGED", quorum: false });
    expect(
      decideQuorum({
        primary: { operatorId: "alchemy", endpointId: "a" },
        secondary: null,
        receiptHashes: ["0x1", null],
        finalizedHeaderHashes: ["0x2", null],
        ancestryCheckedOnBoth: false,
      }).reason,
    ).toBe("SINGLE_OPERATOR_FORBIDDEN");
    expect(
      decideQuorum({
        primary: { operatorId: "alchemy", endpointId: "a" },
        secondary: { operatorId: "quicknode", endpointId: "b" },
        receiptHashes: ["0x1", "0x9"],
        finalizedHeaderHashes: ["0x2", "0x2"],
        ancestryCheckedOnBoth: true,
      }),
    ).toMatchObject({ confirmFinality: false, fundingVerified: false, reason: "RECEIPT_DISAGREEMENT" });
  });

  it("keeps the studio path on real consent and an unsigned Sepolia draft", () => {
    expect(() => assertProfileBelongsToActor("moc:actor:a", "moc:actor:b")).toThrow(/PROFILE_ACTOR_MISMATCH/);
    const cleaver = FIVE_BANDS.find((band) => band.bandId === "cleaver");
    expect(cleaver?.wallet).toBeNull();
    expect(cleaver?.consent).toBe("missing");
    const source = consentedSource();
    expect(() =>
      draftSepoliaQuoteFromConsentedRelease({
        ...source,
        participants: [{ ...source.participants[0], invite: { acceptedAt: null, consentPayloadHash: null } }],
      }),
    ).toThrow(/CONSENT_MISSING/);
    const draft = draftSepoliaQuoteFromConsentedRelease(source);
    expect(draft.chainId).toBe(84532);
    expect(draft.submission).toBe("BLOCKED");
    expect(draft.privySession).toBe("NOT_VALIDATED");
    expect(draft.consentInvented).toBe(false);
    const handoff = prepareBlockedCheckoutHandoff({
      verifyingContract: null,
      authorization: {
        orderId: bytes32,
        snapshotHash: bytes32,
        payer: "0x3333333333333333333333333333333333333333",
        token: draft.token as Hex,
        grossAmount: draft.priceMinor,
        expiresAt: 1_700_000_900n,
        recipientsHash: bytes32,
        policyVersion: draft.policy.version,
        policyIdHash: bytes32,
      },
    });
    expect(handoff).toMatchObject({
      signed: false,
      signature: null,
      broadcast: false,
      digest: null,
      fundingVerified: false,
      access: "WITHHELD",
      secondSettlement: false,
      reason: "CONTRACT_ADDRESS_MISSING",
    });
    assertTestnetPolicyClosed();
  });

  it("builds a manifest without secrets and keeps shared database migration blocked", async () => {
    const canary = "super-secret-canary-value";
    const manifest = buildActivationManifest({
      DATABASE_URL: `postgresql://moc:${canary}@127.0.0.1:5432/moc_p4`,
      PRIVY_APP_SECRET: canary,
      MOC_ORDER_SIGNER_ADDRESS: privateKey,
    });
    expect(JSON.stringify(manifest)).not.toContain(canary);
    expect(JSON.stringify(manifest)).not.toContain(privateKey);
    expect(manifest.resources.checkout).toBe("BLOCKED");
    expect(manifest.resources.sharedDatabaseMigration).toBe("BLOCKED");
    expect(manifest.resources.productiveAccounting).toBe("BLOCKED");
    expect(manifest.resources.migrationArtifact).toBe("READY");
    expect(manifest.resources.orderSigner).toBe("BLOCKED");
    expect(manifest.liveSubmissionPermitted).toBe(false);
    expect(classifyDatabaseTarget("postgresql://moc@db.supabase.co:5432/postgres")).toBe("SHARED_SUPABASE_BLOCKED");
    const migrations = readMigrationReadiness();
    expect(migrations.pilotCheckoutPresent).toBe(true);
    expect(migrations.requiredMigrationsPresent).toBe(true);
    expect(migrations.order).toContain("20261105221500_g4_b8a_successor_unique");
    const checkoutAt = migrations.order.indexOf("20261029190000_pilot_checkout_order");
    const successorAt = migrations.order.indexOf("20261105221500_g4_b8a_successor_unique");
    expect(successorAt).toBeGreaterThan(checkoutAt);
    expect(migrations.pilotCheckoutIsLast).toBe(false);
    expect(migrations.downSqlPresent).toBe(true);
    expect(migrations.migrationWritesEconomicRevenue).toBe(false);
    expect(migrations.postCheckoutWritesEconomicRevenue).toBe(false);
    expect(migrations.postCheckoutInsertsCheckoutOrder).toBe(false);
    expect(migrations.sharedApplyPermitted).toBe(false);
    const response = GET();
    expect(response.status).toBe(403);
    const body = await response.json();
    expect(body.manifest.resources.checkout).toBe("BLOCKED");
    expect(body.liveSubmissionPermitted).toBe(false);
  });
});
