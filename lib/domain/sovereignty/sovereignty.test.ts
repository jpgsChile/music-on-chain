import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { hashSessionToken } from "@/lib/auth/actorSession";
import { C_BIND_PROFILE } from "@/lib/c-bind/contract";
import { createCBindEngine } from "@/lib/c-bind/engine";
import { createMemoryStore } from "@/lib/c-bind/store";
import {
  MOC_PRODUCT_FEE_POLICY_V2,
  MOC_REDEMPTION_FEE_POLICY_V1,
  creatorShareBps,
} from "@/lib/domain/economics/policy";
import { acceptParticipationInvite, issueParticipationInvite } from "@/lib/domain/participation/invite";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { classifyParticipationConsent } from "./consent";
import { buildSovereigntyExport, writeSovereigntyPackage } from "./export";
import { createLocalTestKeyProvider, publicKeyHex } from "./keys";
import {
  executeRecovery,
  requestRecovery,
  timelockRecovery,
  verifyRecovery,
} from "./recovery";
import { createRightsLedger } from "./rights";
import { verifyExportDirectory, verifySovereigntyPackage } from "./verify";

const ARTIST = "moc:actor:11111111-1111-4111-8111-111111111111";
const FAN = "moc:actor:22222222-2222-4222-8222-222222222222";
const OTHER = "moc:actor:33333333-3333-4333-8333-333333333333";

describe("sovereignty local MVP", { timeout: 30_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
  });

  async function db() {
    const opened = await openIsolatedPrisma();
    client = opened.client;
    file = opened.file;
    await opened.client.actor.createMany({
      data: [{ actorRef: ARTIST }, { actorRef: FAN }, { actorRef: OTHER }],
    });
    return opened.client;
  }

  async function releaseFor(prisma: PrismaClient, actorRef: string, title: string) {
    const work = await prisma.musicalWork.create({ data: { actorRef, title } });
    return prisma.musicRelease.create({
      data: {
        workId: work.id,
        actorRef,
        title,
        releaseType: "single",
        language: "es",
        primaryGenre: "pop",
      },
    });
  }

  it("accepts the same consent hash twice and rejects another actor", async () => {
    const prisma = await db();
    const release = await releaseFor(prisma, ARTIST, "Shared");
    const participation = await prisma.participation.create({
      data: {
        releaseId: release.id,
        displayName: "Fan",
        email: "fan-secret@example.com",
        role: "performer",
        revenueSharePercent: 20,
      },
    });
    const { token } = await issueParticipationInvite(
      { participationId: participation.id, ownerActorRef: ARTIST },
      prisma
    );
    const first = await acceptParticipationInvite({ token, actorRef: FAN }, prisma);
    const second = await acceptParticipationInvite({ token, actorRef: FAN }, prisma);
    expect(second.idempotent).toBe(true);
    expect(second.consentPayloadHash).toBe(first.consentPayloadHash);
    expect(second.legalTitle).toBe(false);
    await expect(acceptParticipationInvite({ token, actorRef: OTHER }, prisma)).rejects.toThrow(
      "ALREADY_BOUND"
    );
  });

  it("rejects a replay of a previous version after the share changes", async () => {
    const prisma = await db();
    const release = await releaseFor(prisma, ARTIST, "Versioned");
    const participation = await prisma.participation.create({
      data: {
        releaseId: release.id,
        displayName: "Fan",
        role: "producer",
        revenueSharePercent: 20,
      },
    });
    const { token } = await issueParticipationInvite(
      { participationId: participation.id, ownerActorRef: ARTIST },
      prisma
    );
    const accepted = await acceptParticipationInvite({ token, actorRef: FAN }, prisma);
    await prisma.participation.update({
      where: { id: participation.id },
      data: { revenueSharePercent: 30 },
    });
    await expect(
      acceptParticipationInvite(
        { token, actorRef: FAN, expectedConsentHash: accepted.consentPayloadHash },
        prisma
      )
    ).rejects.toThrow("CONSENT_VERSION_MISMATCH");
    const stored = await prisma.participationInvite.findUnique({
      where: { participationId: participation.id },
    });
    expect(stored?.consentPayloadHash).toBe(accepted.consentPayloadHash);
    expect(MOC_PRODUCT_FEE_POLICY_V2.protocolFeeBps).toBe(1000);
  });

  it("keeps historical accepts unverified and does not invent a hash", async () => {
    const prisma = await db();
    const release = await releaseFor(prisma, ARTIST, "Legacy");
    const participation = await prisma.participation.create({
      data: {
        releaseId: release.id,
        displayName: "Fan",
        actorRef: FAN,
        role: "performer",
        revenueSharePercent: 20,
      },
    });
    const token = "legacy-token";
    await prisma.participationInvite.create({
      data: {
        participationId: participation.id,
        tokenHash: hashSessionToken(token),
        createdByActorRef: ARTIST,
        acceptedAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    });
    await expect(acceptParticipationInvite({ token, actorRef: FAN }, prisma)).rejects.toThrow(
      "LEGACY_CONSENT_UNVERIFIED"
    );
    const row = await prisma.participationInvite.findUnique({
      where: { participationId: participation.id },
    });
    expect(row?.consentPayloadHash).toBeNull();
    expect(
      classifyParticipationConsent({
        actorRef: FAN,
        acceptedAt: row?.acceptedAt ?? null,
        storedHash: null,
        currentHash: "unused",
      })
    ).toBe("LEGACY_UNVERIFIED");
  });

  it("exports only the requesting actor and omits amounts, secrets, and legal title", async () => {
    const prisma = await db();
    const own = await releaseFor(prisma, ARTIST, "Own catalog");
    const hidden = await releaseFor(prisma, OTHER, "PRIVATE-OTHER-RELEASE");
    await prisma.participation.create({
      data: {
        releaseId: own.id,
        displayName: "Fan",
        email: "fan-secret@example.com",
        actorRef: FAN,
        role: "performer",
        revenueSharePercent: 20,
      },
    });
    await prisma.identityBinding.create({
      data: {
        issuer: "privy",
        subject: "privy-secret-subject",
        actorRef: ARTIST,
        status: "VIGENTE",
      },
    });
    await prisma.economicRevenue.create({
      data: {
        id: "rev-artist",
        originKind: "sale",
        originId: "sale-artist",
        grossUnits: "1000000",
        protocolFeeUnits: "100000",
        convenienceFeeUnits: "0",
        netUnits: "900000",
        scale: 6,
        asset: "USDC",
        policyId: "moc-product-fee-v2",
        policyVersion: 2,
        protocolFeeBps: 1000,
        ruleId: "rule",
        occurredAt: new Date("2026-10-12T00:00:00.000Z"),
        entitlements: {
          create: {
            id: "ent-artist",
            distributionId: "dist-artist",
            actorRef: ARTIST,
            units: "777777",
            scale: 6,
            asset: "USDC",
            shareBps: 9000,
            sourceKind: "participation",
            status: "recorded",
            createdAt: new Date("2026-10-12T00:00:00.000Z"),
          },
        },
      },
    });
    await prisma.economicRevenue.create({
      data: {
        id: "rev-other",
        originKind: "sale",
        originId: "sale-other",
        releaseId: hidden.id,
        grossUnits: "424242",
        protocolFeeUnits: "0",
        convenienceFeeUnits: "0",
        netUnits: "424242",
        scale: 6,
        asset: "USDC",
        policyId: "moc-product-fee-v2",
        policyVersion: 2,
        protocolFeeBps: 1000,
        ruleId: "rule",
        occurredAt: new Date("2026-10-12T00:00:00.000Z"),
        entitlements: {
          create: {
            id: "ent-other",
            distributionId: "dist-other",
            actorRef: OTHER,
            units: "424242",
            scale: 6,
            asset: "USDC",
            shareBps: 10000,
            sourceKind: "participation",
            status: "recorded",
            createdAt: new Date("2026-10-12T00:00:00.000Z"),
          },
        },
      },
    });
    const keys = createLocalTestKeyProvider();
    const pkg = await buildSovereigntyExport(prisma, {
      actorRef: ARTIST,
      requesterActorRef: ARTIST,
      keys,
      now: "2026-10-12T00:00:00.000Z",
    });
    const packed = JSON.stringify(pkg.files);
    expect(packed).not.toContain("777777");
    expect(packed).not.toContain("424242");
    expect(packed).not.toContain("PRIVATE-OTHER-RELEASE");
    expect(packed).not.toContain("fan-secret@example.com");
    expect(packed).not.toContain("privy-secret-subject");
    expect(packed).toContain("Own catalog");
    expect(packed).toContain("UNVERIFIED_OFFLINE");
    expect(JSON.parse(pkg.files["manifest.json"]).legalTitle).toBe(false);

    const withAmounts = await buildSovereigntyExport(prisma, {
      actorRef: ARTIST,
      requesterActorRef: ARTIST,
      keys,
      includeAmounts: true,
      now: "2026-10-12T00:00:00.000Z",
    });
    expect(withAmounts.files["economics/entitlements.json"]).toContain("777777");
    expect(withAmounts.files["economics/entitlements.json"]).not.toContain("424242");

    const trusted = publicKeyHex(keys.publicKey);
    const intact = verifySovereigntyPackage(pkg.files, trusted);
    expect(intact.ok).toBe(true);
    expect(intact.integrity).toBe("PASS");
    expect(intact.authenticity).toBe("PASS");
    expect(intact.legalTitle).toBe(false);
    expect(intact.onChain).toBe("UNVERIFIED_OFFLINE");

    const altered = { ...pkg.files, "catalog/releases.json": pkg.files["catalog/releases.json"] + " " };
    expect(verifySovereigntyPackage(altered, trusted).integrity).toBe("FAIL");

    const signature = JSON.parse(pkg.files["signatures/manifest.sig"]) as { signature: string };
    signature.signature = signature.signature.startsWith("ab")
      ? `cd${signature.signature.slice(2)}`
      : `ab${signature.signature.slice(2)}`;
    const badSig = {
      ...pkg.files,
      "signatures/manifest.sig": JSON.stringify(signature),
    };
    expect(verifySovereigntyPackage(badSig, trusted).authenticity).toBe("FAIL");

    const otherKey = publicKeyHex(createLocalTestKeyProvider("other").publicKey);
    const untrusted = verifySovereigntyPackage(pkg.files, otherKey);
    expect(untrusted.authenticity).toBe("FAIL");
    expect(untrusted.ok).toBe(false);

    const noAnchor = verifySovereigntyPackage(pkg.files);
    expect(noAnchor.authenticity).toBe("UNTRUSTED_KEY");
    expect(noAnchor.ok).toBe(false);

    const missing = { ...pkg.files };
    delete missing["catalog/releases.json"];
    expect(verifySovereigntyPackage(missing, trusted).errors).toContain(
      "MISSING_FILE:catalog/releases.json"
    );

    const dir = mkdtempSync(path.join(tmpdir(), "moc-export-"));
    try {
      writeSovereigntyPackage(dir, pkg);
      expect(verifyExportDirectory(dir, trusted).ok).toBe(true);
      expect(readFileSync(path.join(dir, "manifest.json"), "utf8")).toContain("moc-sovereignty-export-v1");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("marks a legacy consent inside the export", async () => {
    const prisma = await db();
    const release = await releaseFor(prisma, ARTIST, "Legacy export");
    const participation = await prisma.participation.create({
      data: {
        releaseId: release.id,
        displayName: "Fan",
        actorRef: FAN,
        role: "performer",
        revenueSharePercent: 20,
      },
    });
    await prisma.participationInvite.create({
      data: {
        participationId: participation.id,
        tokenHash: hashSessionToken("legacy-export"),
        createdByActorRef: ARTIST,
        acceptedAt: new Date("2026-01-01T00:00:00.000Z"),
      },
    });
    const pkg = await buildSovereigntyExport(prisma, {
      actorRef: ARTIST,
      requesterActorRef: ARTIST,
      keys: createLocalTestKeyProvider(),
      now: "2026-10-12T00:00:00.000Z",
    });
    const consents = JSON.parse(pkg.files["rights/consents.json"]) as {
      status: string;
      payloadHash: string | null;
      legalTitle: boolean;
      rightsAgreement: boolean;
    }[];
    expect(consents[0]).toMatchObject({
      status: "LEGACY_UNVERIFIED",
      payloadHash: null,
      legalTitle: false,
      rightsAgreement: false,
    });
  });

  it("blocks R2 and does not execute R0 or R1", () => {
    const r1 = timelockRecovery(
      verifyRecovery(requestRecovery({ id: "r1", actorRef: FAN, level: "R1" }), {
        sessionActorRef: FAN,
      })
    );
    expect(r1.state).toBe("TIMELOCKED");
    expect(() => executeRecovery(r1)).toThrow("RECOVERY_PARAMETERS_UNAPPROVED");
    expect(r1.state).toBe("TIMELOCKED");

    const r0 = requestRecovery({ id: "r0", actorRef: FAN, level: "R0" });
    expect(() => verifyRecovery(r0, { sessionActorRef: FAN, proofOfControl: true })).toThrow(
      "R0_BLOCKED_NO_PROOF_OF_CONTROL"
    );

    const r2 = requestRecovery({ id: "r2", actorRef: FAN, level: "R2" });
    expect(r2.blockReason).toBe("R2_BLOCKED_PENDING_CDR008_REVIEW");
    expect(() => executeRecovery(r2)).toThrow("R2_BLOCKED_PENDING_CDR008_REVIEW");
    expect(() => verifyRecovery(requestRecovery({ id: "r3", actorRef: FAN, level: "R3" }), {
      sessionActorRef: FAN,
    })).toThrow("DESIGN_ONLY");
    const source = readFileSync(path.join(__dirname, "recovery.ts"), "utf8");
    expect(source).not.toContain("createCBindEngine");
    expect(source).not.toContain("replaceActorWallet");
    expect(source).not.toContain("@/lib/c-bind");
  });

  it("keeps rights, disputes, and entitlements from becoming title or settlement", () => {
    const ledger = createRightsLedger();
    expect(() => ledger.participationIsNotTitle()).toThrow("PARTICIPATION_IS_NOT_TITLE");
    const claim = ledger.createClaim({
      id: "claim-1",
      actorRef: ARTIST,
      objectKind: "music_release",
      objectId: "release-1",
      kind: "economic_participation",
      statement: "Fan shares income",
    });
    ledger.declare(claim.id, ARTIST);
    ledger.requestConsent(claim.id, [FAN]);
    const pending = ledger.createAgreement("agreement-1", [claim.id]);
    expect(() => ledger.economicRule(pending.id)).toThrow("AGREEMENT_NOT_ACCEPTED");
    ledger.recordConsent({ claimId: claim.id, actorRef: FAN, payloadHash: claim.versionHash });
    ledger.recordConsent({ claimId: claim.id, actorRef: FAN, payloadHash: claim.versionHash });
    expect(() =>
      ledger.recordConsent({ claimId: claim.id, actorRef: FAN, payloadHash: "other-version" })
    ).toThrow("CONSENT_VERSION_MISMATCH");
    const accepted = ledger.createAgreement("agreement-2", [claim.id]);
    expect(accepted.state).toBe("ACCEPTED");
    expect(accepted.legalTitle).toBe(false);
    expect(() => ledger.economicRule(accepted.id)).toThrow("ECONOMIC_RULE_NOT_ENABLED");
    const dispute = ledger.openDispute({ id: "dispute-1", claimId: claim.id, openedBy: FAN });
    expect(dispute.settlementEffect).toBe("NONE");
    ledger.freezeEntitlement({ id: "ent-1", units: "10", shareBps: 2000 });
    expect(() => ledger.rewriteEntitlement("ent-1")).toThrow("ENTITLEMENT_IMMUTABLE");
  });

  it("does not regress the 90/10 kernel, Fan Economy 0 bps, or C-BIND/1", async () => {
    expect(MOC_PRODUCT_FEE_POLICY_V2.protocolFeeBps).toBe(1000);
    expect(creatorShareBps(MOC_PRODUCT_FEE_POLICY_V2)).toBe(9000);
    expect(MOC_REDEMPTION_FEE_POLICY_V1.protocolFeeBps).toBe(0);
    expect(MOC_REDEMPTION_FEE_POLICY_V1.convenienceFeeBps).toBe(0);

    const store = createMemoryStore({ actors: ["actor-1"] });
    const engine = createCBindEngine(store, () => "2026-10-12T00:00:00.000Z");
    const proof = { sufficient: true };
    const first = await engine.bind({
      authSubject: { issuer: "privy", subject: "one" },
      actorRef: "actor-1",
      proof,
      profileVersion: C_BIND_PROFILE,
    });
    expect(first.ok).toBe(true);
    const second = await engine.bind({
      authSubject: { issuer: "privy", subject: "two" },
      actorRef: "actor-1",
      proof,
      profileVersion: C_BIND_PROFILE,
    });
    expect(second).toEqual({ ok: false, error: "CONFLICT" });
    await engine.revoke({
      authSubject: { issuer: "privy", subject: "one" },
      actorRef: "actor-1",
      profileVersion: C_BIND_PROFILE,
    });
    const rebound = await engine.bind({
      authSubject: { issuer: "privy", subject: "one" },
      actorRef: "actor-1",
      proof,
      profileVersion: C_BIND_PROFILE,
    });
    expect(rebound).toEqual({ ok: false, error: "REVOKED" });
  });
});
