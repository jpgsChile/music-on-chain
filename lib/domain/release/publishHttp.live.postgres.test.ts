/**
 * G4-B6B live DEV HTTP publish. Skipped unless MOC_B6B_LIVE=1.
 * Talks to a real Next server. Does not call the test activation setter.
 */
import { createHash } from "node:crypto";
import { afterAll, describe, expect, it } from "vitest";
import { createPrismaClient } from "@/lib/db";
import { issueActorSession } from "@/lib/auth/actorSession";
import { assessUsdcDepositPolicy } from "@/lib/auth/usdcDepositPolicy";
import { evaluateSepoliaActivation } from "@/lib/domain/payments/sepolia/activationGate";
import { createR2MediaStorage } from "@/lib/adapters/media/r2/r2MediaStorage";
import { loadR2Config } from "@/lib/adapters/media/r2/config";
import { OWNER_SELF_CONSENT_STATEMENT_ID } from "@/lib/domain/sovereignty/consent";
import { acceptParticipationConsent } from "./consentService";
import { createDraftRelease } from "./draftService";

const LIVE = process.env.MOC_B6B_LIVE === "1" && process.env.MOC_B6B_PHASE !== "inactive";
const INACTIVE = process.env.MOC_B6B_LIVE === "1" && process.env.MOC_B6B_PHASE === "inactive";
const BASE = process.env.MOC_B6B_BASE ?? "http://127.0.0.1:3016";
const describeLive = LIVE ? describe : describe.skip;
const describeInactive = INACTIVE ? describe : describe.skip;

const OWNER = "moc:actor:g4b6b-owner";
const STRANGER = "moc:actor:g4b6b-stranger";
const OWNER_PROFILE = "profile-g4b6b-owner";
const STRANGER_PROFILE = "profile-g4b6b-stranger";

describeLive("G4-B6B live DEV HTTP publish", { timeout: 120_000 }, () => {
  const prisma = LIVE ? createPrismaClient() : (null as never);
  const keys: string[] = [];
  let ownerToken = "";
  let strangerToken = "";
  let replayId = "";
  let raceId = "";

  afterAll(async () => {
    if (!LIVE) return;
    await cleanup(prisma, keys);
    await prisma.$disconnect();
  });

  it("publishes over real HTTP, replays, rejects a stranger, and serializes a second race", async () => {
    const url = new URL(process.env.DATABASE_URL ?? "http://invalid");
    expect(url.hostname).toBe("127.0.0.1");
    expect(url.port).toBe("5434");
    expect(url.pathname).toBe("/moc_pilot_identity");

    const r2 = loadR2Config();
    expect(r2.ok).toBe(true);
    if (!r2.ok) return;
    expect(r2.config.bucket).toBe("moc-media-dev");
    const storage = createR2MediaStorage(r2.config);

    await cleanup(prisma, []);
    await prisma.actor.create({ data: { actorRef: OWNER } });
    await prisma.actor.create({ data: { actorRef: STRANGER } });
    await prisma.artistProfile.create({
      data: { id: OWNER_PROFILE, actorRef: OWNER, artisticName: "G4-B6B Owner" },
    });
    await prisma.artistProfile.create({
      data: { id: STRANGER_PROFILE, actorRef: STRANGER, artisticName: "G4-B6B Stranger" },
    });
    await prisma.identityBinding.create({
      data: { issuer: "privy", subject: "did:privy:g4b6b-owner", actorRef: OWNER, status: "VIGENTE" },
    });
    await prisma.identityBinding.create({
      data: { issuer: "privy", subject: "did:privy:g4b6b-stranger", actorRef: STRANGER, status: "VIGENTE" },
    });

    const ownerSession = await issueActorSession(
      { actorRef: OWNER, issuer: "privy", subject: "did:privy:g4b6b-owner" },
      prisma
    );
    const strangerSession = await issueActorSession(
      { actorRef: STRANGER, issuer: "privy", subject: "did:privy:g4b6b-stranger" },
      prisma
    );
    ownerToken = ownerSession.token;
    strangerToken = strangerSession.token;
    expect(ownerToken.length).toBeGreaterThan(20);

    async function ready(id: string, kind: "MASTER" | "PREVIEW") {
      const body = Buffer.from(`G4-B6B synthetic ${kind} ${id}`);
      const sha = createHash("sha256").update(body).digest("hex");
      const key = `profiles/${OWNER_PROFILE}/${kind}/${id}`;
      keys.push(key);
      const grant = await storage.createUploadIntent({
        artistProfileId: OWNER_PROFILE,
        actorRef: OWNER,
        mediaKind: kind,
        contentType: "application/octet-stream",
        sizeBytes: body.length,
        sha256Hex: sha,
        objectKey: key,
      });
      if (grant.transport.mode !== "presigned_put") {
        throw new Error("EXPECTED_PRESIGNED_PUT");
      }
      const put = await fetch(grant.transport.url, {
        method: "PUT",
        headers: grant.transport.headers,
        body,
      });
      expect(put.ok).toBe(true);
      await prisma.mediaAsset.create({
        data: {
          id,
          artistProfileId: OWNER_PROFILE,
          createdByActorRef: OWNER,
          storageKey: key,
          mediaKind: kind,
          contentType: "application/octet-stream",
          sizeBytes: BigInt(body.length),
          declaredSha256: sha,
          verifiedSha256: sha,
          uploadStatus: "READY",
          updatedAt: new Date(),
        },
      });
    }

    await ready("g4b6b-master-replay", "MASTER");
    await ready("g4b6b-preview-replay", "PREVIEW");
    await ready("g4b6b-master-race", "MASTER");
    await ready("g4b6b-preview-race", "PREVIEW");

    const checkoutBefore = await prisma.pilotCheckoutOrder.count();
    const revenueBefore = await prisma.economicRevenue.count();

    const replay = await createDraftRelease(
      {
        actorRef: OWNER,
        artistProfileId: OWNER_PROFILE,
        draftIdempotencyKey: "g4b6b-replay",
        title: "G4-B6B Replay",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        tracks: [
          {
            title: "Synthetic",
            masterMediaAssetId: "g4b6b-master-replay",
            previewMediaAssetId: "g4b6b-preview-replay",
          },
        ],
        participations: [
          {
            displayName: "G4-B6B Owner",
            actorRef: OWNER,
            role: "composer",
            revenueSharePercent: 100,
            revenueShareBps: 10_000,
          },
        ],
      },
      prisma
    );
    replayId = replay.release.id;
    const replayPart = await prisma.participation.findFirstOrThrow({ where: { releaseId: replayId } });
    await acceptParticipationConsent(
      {
        participationId: replayPart.id,
        actorRef: OWNER,
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      prisma
    );

    const first = await postPublish(BASE, replayId, ownerToken, "g4b6b-pub-replay");
    expect(first.status).toBe(200);
    expect(first.json.ok).toBe(true);
    expect(first.json.idempotent).toBe(false);
    expect(first.json.value?.status).toBe("PUBLISHED");
    expect(first.json.value?.publishedAt).toBeTruthy();
    expect(first.json.value?.tokenId ?? null).toBeNull();
    expect(JSON.stringify(first.json)).not.toMatch(/storageKey|r2\.cloudflarestorage|X-Amz-/);

    const stored = await prisma.musicRelease.findUniqueOrThrow({ where: { id: replayId } });
    expect(stored.status).toBe("PUBLISHED");
    expect(stored.publishedAt).not.toBeNull();
    expect(stored.tokenId).toBeNull();

    const second = await postPublish(BASE, replayId, ownerToken, "g4b6b-pub-replay");
    expect(second.status).toBe(200);
    expect(second.json.idempotent).toBe(true);
    const rows = await prisma.musicRelease.count({ where: { draftIdempotencyKey: "g4b6b-replay" } });
    expect(rows).toBe(1);

    const foreign = await postPublish(BASE, replayId, strangerToken, "g4b6b-pub-foreign", STRANGER_PROFILE);
    expect(foreign.status).toBe(404);

    const race = await createDraftRelease(
      {
        actorRef: OWNER,
        artistProfileId: OWNER_PROFILE,
        draftIdempotencyKey: "g4b6b-race",
        title: "G4-B6B Race",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        tracks: [
          {
            title: "Synthetic race",
            masterMediaAssetId: "g4b6b-master-race",
            previewMediaAssetId: "g4b6b-preview-race",
          },
        ],
        participations: [
          {
            displayName: "G4-B6B Owner",
            actorRef: OWNER,
            role: "composer",
            revenueSharePercent: 100,
            revenueShareBps: 10_000,
          },
        ],
      },
      prisma
    );
    raceId = race.release.id;
    const racePart = await prisma.participation.findFirstOrThrow({ where: { releaseId: raceId } });
    await acceptParticipationConsent(
      {
        participationId: racePart.id,
        actorRef: OWNER,
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      prisma
    );

    const [left, right] = await Promise.all([
      postPublish(BASE, raceId, ownerToken, "g4b6b-pub-race"),
      postPublish(BASE, raceId, ownerToken, "g4b6b-pub-race"),
    ]);
    const oks = [left, right].filter((r) => r.status === 200 && r.json.ok === true);
    const transitions = oks.filter((r) => r.json.idempotent === false);
    expect(transitions.length).toBeLessThanOrEqual(1);
    expect(oks.length).toBeGreaterThanOrEqual(1);
    const raced = await prisma.musicRelease.findUniqueOrThrow({ where: { id: raceId } });
    expect(raced.status).toBe("PUBLISHED");
    expect(await prisma.musicRelease.count({ where: { draftIdempotencyKey: "g4b6b-race" } })).toBe(1);

    expect(await prisma.pilotCheckoutOrder.count()).toBe(checkoutBefore);
    expect(await prisma.economicRevenue.count()).toBe(revenueBefore);
    expect(assessUsdcDepositPolicy(84532).depositsEnabled).toBe(false);
    expect(evaluateSepoliaActivation({ MOC_BASE_SEPOLIA_CHECKOUT_ENABLED: "true" }).accessGranted).toBe(false);

    const master = await storage.createReadGrant(
      `profiles/${OWNER_PROFILE}/MASTER/g4b6b-master-replay`,
      30
    );
    expect(master.url).toContain("X-Amz-");
    expect(master.url).not.toMatch(/\/public\//);
  });
});

describeInactive("G4-B6B restored HTTP publish is inactive", { timeout: 60_000 }, () => {
  const prisma = createPrismaClient();

  afterAll(async () => {
    await cleanup(prisma, []);
    await prisma.$disconnect();
  });

  it("returns 403 PUBLISH_HTTP_INACTIVE on the restored DEV server", async () => {
    await cleanup(prisma, []);
    await prisma.actor.create({ data: { actorRef: OWNER } });
    await prisma.artistProfile.create({
      data: { id: OWNER_PROFILE, actorRef: OWNER, artisticName: "G4-B6B Owner" },
    });
    await prisma.identityBinding.create({
      data: { issuer: "privy", subject: "did:privy:g4b6b-owner", actorRef: OWNER, status: "VIGENTE" },
    });
    const session = await issueActorSession(
      { actorRef: OWNER, issuer: "privy", subject: "did:privy:g4b6b-owner" },
      prisma
    );
    const draft = await createDraftRelease(
      {
        actorRef: OWNER,
        artistProfileId: OWNER_PROFILE,
        draftIdempotencyKey: "g4b6b-inactive",
        title: "G4-B6B Inactive",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        tracks: [{ title: "None" }],
        participations: [
          {
            displayName: "G4-B6B Owner",
            actorRef: OWNER,
            role: "composer",
            revenueSharePercent: 100,
            revenueShareBps: 10_000,
          },
        ],
      },
      prisma
    );
    const res = await postPublish(BASE, draft.release.id, session.token, "g4b6b-pub-inactive");
    expect(res.status).toBe(403);
    expect(res.json.error).toBe("PUBLISH_HTTP_INACTIVE");
    const row = await prisma.musicRelease.findUniqueOrThrow({ where: { id: draft.release.id } });
    expect(row.status).toBe("DRAFT");
    expect(row.publishedAt).toBeNull();
  });
});

async function postPublish(
  base: string,
  id: string,
  token: string,
  idempotencyKey: string,
  artistProfileId = OWNER_PROFILE
) {
  const res = await fetch(`${base}/api/releases/${id}/publish`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      "content-type": "application/json",
      "idempotency-key": idempotencyKey,
    },
    body: JSON.stringify({ artistProfileId, publishIdempotencyKey: idempotencyKey }),
  });
  const json = (await res.json()) as {
    ok?: boolean;
    error?: string;
    idempotent?: boolean;
    value?: { status?: string; publishedAt?: string; tokenId?: string | null };
  };
  return { status: res.status, json };
}

async function cleanup(
  prisma: ReturnType<typeof createPrismaClient>,
  keys: string[]
) {
  const actors = [OWNER, STRANGER];
  const profiles = [OWNER_PROFILE, STRANGER_PROFILE];
  await prisma.musicRelease.deleteMany({ where: { actorRef: { in: actors } } });
  await prisma.musicalWork.deleteMany({ where: { actorRef: { in: actors } } });
  await prisma.mediaAsset.deleteMany({ where: { artistProfileId: { in: profiles } } });
  await prisma.actorSession.deleteMany({ where: { actorRef: { in: actors } } });
  await prisma.identityBinding.deleteMany({ where: { actorRef: { in: actors } } });
  await prisma.artistProfile.deleteMany({ where: { id: { in: profiles } } });
  await prisma.actor.deleteMany({ where: { actorRef: { in: actors } } });

  const r2 = loadR2Config();
  if (r2.ok) {
    const storage = createR2MediaStorage(r2.config);
    for (const key of keys) {
      await storage.deleteObject(key).catch(() => undefined);
    }
  }
}
