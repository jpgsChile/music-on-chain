import { lstatSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { hashSessionToken } from "@/lib/auth/actorSession";
import { acceptParticipationInvite, issueParticipationInvite } from "@/lib/domain/participation/invite";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { canonicalJson, sha256Hex } from "./canonical";
import { buildParticipationConsentPayload, participationConsentHash } from "./consent";
import { buildSovereigntyExport, writeSovereigntyPackage } from "./export";
import { createLocalTestKeyProvider, publicKeyHex } from "./keys";
import { verifyExportDirectory, verifySovereigntyPackage } from "./verify";

const ARTIST = "moc:actor:11111111-1111-4111-8111-111111111111";
const FAN = "moc:actor:22222222-2222-4222-8222-222222222222";
const OTHER = "moc:actor:33333333-3333-4333-8333-333333333333";

describe("sovereignty integrity", { timeout: 30_000 }, () => {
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

  async function invited(prisma: PrismaClient, percent = 20) {
    const work = await prisma.musicalWork.create({ data: { actorRef: ARTIST, title: "Work" } });
    const release = await prisma.musicRelease.create({
      data: {
        workId: work.id,
        actorRef: ARTIST,
        title: "Release",
        releaseType: "single",
        language: "es",
        primaryGenre: "pop",
        priceUsdc: 12.5,
      },
    });
    await prisma.musicTrack.create({
      data: { releaseId: release.id, title: "Track", lyrics: "secret-lyrics" },
    });
    const participation = await prisma.participation.create({
      data: {
        releaseId: release.id,
        displayName: "Fan",
        email: "fan-secret@example.com",
        role: "performer",
        revenueSharePercent: percent,
      },
    });
    const { token } = await issueParticipationInvite(
      { participationId: participation.id, ownerActorRef: ARTIST },
      prisma
    );
    return { release, participation, token };
  }

  it("canonicalizes object key order and binds the hash to actor and bps", () => {
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe(canonicalJson({ a: { c: 3, d: 2 }, b: 1 }));
    const left = participationConsentHash(
      buildParticipationConsentPayload({
        participationId: "p",
        actorRef: FAN,
        role: "performer",
        revenueSharePercent: 20,
        releaseId: "r",
        releaseVersion: 1,
      })
    );
    const right = participationConsentHash(
      buildParticipationConsentPayload({
        participationId: "p",
        actorRef: FAN,
        role: "performer",
        revenueSharePercent: 20,
        releaseId: "r",
        releaseVersion: 1,
      })
    );
    const otherActor = participationConsentHash(
      buildParticipationConsentPayload({
        participationId: "p",
        actorRef: OTHER,
        role: "performer",
        revenueSharePercent: 20,
        releaseId: "r",
        releaseVersion: 1,
      })
    );
    const otherBps = participationConsentHash(
      buildParticipationConsentPayload({
        participationId: "p",
        actorRef: FAN,
        role: "performer",
        revenueSharePercent: 30,
        releaseId: "r",
        releaseVersion: 1,
      })
    );
    expect(left).toBe(right);
    expect(left).not.toBe(otherActor);
    expect(left).not.toBe(otherBps);
    expect(sha256Hex(canonicalJson({ a: 1 }))).toHaveLength(64);
  });

  it("lets one of two concurrent actors win and keeps the share", async () => {
    const prisma = await db();
    const { participation, token } = await invited(prisma, 20);
    const results = await Promise.allSettled([
      acceptParticipationInvite({ token, actorRef: FAN }, prisma),
      acceptParticipationInvite({ token, actorRef: OTHER }, prisma),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ message: "ALREADY_BOUND" });
    const row = await prisma.participation.findUnique({ where: { id: participation.id } });
    const invite = await prisma.participationInvite.findUnique({
      where: { participationId: participation.id },
    });
    expect(row?.revenueSharePercent).toBe(20);
    expect([FAN, OTHER]).toContain(row?.actorRef);
    expect(invite?.consentPayloadHash).toBe(
      (fulfilled[0] as PromiseFulfilledResult<{ consentPayloadHash: string }>).value.consentPayloadHash
    );
    expect(invite?.consentVersion).toBe("2");
  });

  it("accepts the same actor twice concurrently as one hash", async () => {
    const prisma = await db();
    const { participation, token } = await invited(prisma, 20);
    const [first, second] = await Promise.all([
      acceptParticipationInvite({ token, actorRef: FAN }, prisma),
      acceptParticipationInvite({ token, actorRef: FAN }, prisma),
    ]);
    expect(first.consentPayloadHash).toBe(second.consentPayloadHash);
    expect(first.legalTitle).toBe(false);
    const row = await prisma.participation.findUnique({ where: { id: participation.id } });
    expect(row?.actorRef).toBe(FAN);
    expect(row?.revenueSharePercent).toBe(20);
  });

  it("does not retarget ActorRef or rewrite a stored hash", async () => {
    const prisma = await db();
    const { participation, token } = await invited(prisma, 20);
    const accepted = await acceptParticipationInvite({ token, actorRef: FAN }, prisma);
    await prisma.participation.update({
      where: { id: participation.id },
      data: { actorRef: OTHER },
    });
    await expect(acceptParticipationInvite({ token, actorRef: OTHER }, prisma)).rejects.toThrow(
      "CONSENT_VERSION_MISMATCH"
    );
    await expect(acceptParticipationInvite({ token, actorRef: FAN }, prisma)).rejects.toThrow(
      "ALREADY_BOUND"
    );
    const invite = await prisma.participationInvite.findUnique({
      where: { participationId: participation.id },
    });
    expect(invite?.consentPayloadHash).toBe(accepted.consentPayloadHash);
    const row = await prisma.participation.findUnique({ where: { id: participation.id } });
    expect(row?.revenueSharePercent).toBe(20);
  });

  it("keeps a legacy accept unverified under a second attempt", async () => {
    const prisma = await db();
    const { participation } = await invited(prisma);
    const token = "legacy-race";
    await prisma.participation.update({
      where: { id: participation.id },
      data: { actorRef: FAN },
    });
    await prisma.participationInvite.update({
      where: { participationId: participation.id },
      data: { tokenHash: hashSessionToken(token), acceptedAt: new Date("2026-01-01T00:00:00.000Z"), consentPayloadHash: null },
    });
    const results = await Promise.allSettled([
      acceptParticipationInvite({ token, actorRef: FAN }, prisma),
      acceptParticipationInvite({ token, actorRef: FAN }, prisma),
    ]);
    expect(results.every((result) => result.status === "rejected")).toBe(true);
    const invite = await prisma.participationInvite.findUnique({
      where: { participationId: participation.id },
    });
    expect(invite?.consentPayloadHash).toBeNull();
  });

  it("refuses another actor's export and strips private fields", async () => {
    const prisma = await db();
    await prisma.artistProfile.create({
      data: { actorRef: ARTIST, artisticName: "Public name", biography: "secret-biography" },
    });
    await invited(prisma);
    await expect(
      buildSovereigntyExport(prisma, {
        actorRef: ARTIST,
        requesterActorRef: OTHER,
        keys: createLocalTestKeyProvider(),
        now: "2026-10-12T00:00:00.000Z",
      })
    ).rejects.toThrow("FORBIDDEN");
    const keys = createLocalTestKeyProvider("current");
    const pkg = await buildSovereigntyExport(prisma, {
      actorRef: ARTIST,
      requesterActorRef: ARTIST,
      keys,
      now: "2026-10-12T00:00:00.000Z",
    });
    const packed = JSON.stringify(pkg.files);
    expect(packed).not.toContain("secret-biography");
    expect(packed).not.toContain("secret-lyrics");
    expect(packed).not.toContain("fan-secret@example.com");
    expect(packed).not.toContain("12.5");
    const trusted = publicKeyHex(keys.publicKey);
    expect(verifySovereigntyPackage(pkg.files, trusted).ok).toBe(true);
    expect(verifySovereigntyPackage(pkg.files, trusted).evidence).toBe("ABSENT");

    const rotated = createLocalTestKeyProvider("next");
    const next = await buildSovereigntyExport(prisma, {
      actorRef: ARTIST,
      requesterActorRef: ARTIST,
      keys: rotated,
      now: "2026-10-12T00:00:00.000Z",
    });
    const nextKey = publicKeyHex(rotated.publicKey);
    const revoked = verifySovereigntyPackage(pkg.files, trusted, {
      revokedPublicKeys: [trusted],
      verifiedAt: "2026-10-12T12:00:00.000Z",
    });
    expect(revoked.errors).toContain("KEY_REVOKED");
    expect(revoked.signature).toBe("VALID_SIGNATURE");
    expect(revoked.historicalTrust).toBe("TRUSTED_SIGNER");
    expect(revoked.trust).toBe("REVOKED_KEY");
    expect(revoked.ok).toBe(false);
    expect(verifySovereigntyPackage(next.files, nextKey, { revokedPublicKeys: [trusted] }).ok).toBe(true);
    expect(
      verifySovereigntyPackage(next.files, nextKey, { revokedKeyIds: ["next"] }).errors
    ).toContain("KEY_REVOKED");

    const altered = { ...pkg.files, "notes.json": "{}" };
    expect(verifySovereigntyPackage(altered, trusted).errors).toContain("UNEXPECTED_FILE:notes.json");
    const traversed = { ...pkg.files, "../secret": "x" };
    expect(verifySovereigntyPackage(traversed, trusted).errors.some((error) => error.startsWith("UNSAFE_PATH"))).toBe(
      true
    );
    const versioned = {
      ...pkg.files,
      "manifest.json": pkg.files["manifest.json"].replace(
        "moc-sovereignty-export-v1",
        "moc-sovereignty-export-v0"
      ),
    };
    const incompatible = verifySovereigntyPackage(versioned, trusted);
    expect(incompatible.ok).toBe(false);
    expect(incompatible.errors).toContain("UNSUPPORTED_FORMAT");

    const missingEvidence = { ...pkg.files };
    delete missingEvidence["evidence/chain.json"];
    expect(verifySovereigntyPackage(missingEvidence, trusted).errors).toContain(
      "MISSING_FILE:evidence/chain.json"
    );
    const consents = JSON.parse(pkg.files["rights/consents.json"]) as { status: string; payloadHash: string | null }[];
    if (consents[0]) {
      consents[0].status = "VERIFIED";
      consents[0].payloadHash = null;
      const bare = { ...pkg.files, "rights/consents.json": JSON.stringify(consents) };
      expect(verifySovereigntyPackage(bare, trusted).errors).toContain("EVIDENCE_ABSENT");
    }

    const dir = mkdtempSync(path.join(tmpdir(), "moc-integrity-"));
    try {
      writeSovereigntyPackage(dir, pkg);
      writeFileSync(path.join(dir, "extra.json"), "{}");
      expect(verifyExportDirectory(dir, trusted).errors).toContain("UNEXPECTED_FILE:extra.json");
      expect(() => writeSovereigntyPackage(dir, { actorRef: ARTIST, files: { "../escape": "x" } })).toThrow(
        "UNSAFE_PATH"
      );
      symlinkSync(path.join(dir, "manifest.json"), path.join(dir, "linked.json"));
      expect(lstatSync(path.join(dir, "linked.json")).isSymbolicLink()).toBe(true);
      expect(verifyExportDirectory(dir, trusted).errors).toContain("UNSAFE_PATH");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("has no administrative recovery route", () => {
    const root = path.resolve(__dirname, "../../../app/api");
    const files = walkFiles(root);
    expect(files.length).toBeGreaterThan(0);
    for (const filePath of files) {
      const source = readFileSync(filePath, "utf8");
      expect(source).not.toContain("requestRecovery");
      expect(source).not.toContain("executeRecovery");
    }
  });
});

function walkFiles(dir: string): string[] {
  const out: string[] = [];
  for (const name of readdirSync(dir, { withFileTypes: true })) {
    const target = path.join(dir, name.name);
    if (name.isDirectory()) out.push(...walkFiles(target));
    else if (name.name.endsWith(".ts") || name.name.endsWith(".tsx")) out.push(target);
  }
  return out;
}
