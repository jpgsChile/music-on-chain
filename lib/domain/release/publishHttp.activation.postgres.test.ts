/**
 * G4-B6A — HTTP publish contract under a test-only activation.
 * The process default stays inactive. Helpers are reset after each case.
 */
import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { issueActorSession } from "@/lib/auth/actorSession";
import { assessUsdcDepositPolicy } from "@/lib/auth/usdcDepositPolicy";
import { installPrismaClient } from "@/lib/db";
import { evaluateSepoliaActivation } from "@/lib/domain/payments/sepolia/activationGate";
import { OWNER_SELF_CONSENT_STATEMENT_ID } from "@/lib/domain/sovereignty/consent";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { POST as createRelease } from "@/app/api/releases/route";
import { PATCH as patchRelease } from "@/app/api/releases/[id]/route";
import { POST as publishReleaseRoute } from "@/app/api/releases/[id]/publish/route";
import { acceptParticipationConsent, revokeParticipationConsent } from "./consentService";
import {
  HTTP_PUBLISH_DEV_ACTIVATION,
  isHttpPublishEndpointEnabled,
  resetHttpPublishEndpointEnabledForTests,
  setHttpPublishEndpointEnabledForTests,
} from "./publishActivation";

async function seedActor(
  client: PrismaClient,
  actorRef: string,
  profileId: string,
  subject: string
) {
  await client.actor.create({ data: { actorRef } });
  await client.artistProfile.create({
    data: { id: profileId, actorRef, artisticName: "Studio" },
  });
  await client.identityBinding.create({
    data: { issuer: "privy", subject, actorRef, status: "VIGENTE" },
  });
  return issueActorSession({ actorRef, issuer: "privy", subject }, client);
}

async function seedAsset(
  client: PrismaClient,
  opts: { id: string; profileId: string; actorRef: string; kind: "MASTER" | "PREVIEW" }
) {
  await client.mediaAsset.create({
    data: {
      id: opts.id,
      artistProfileId: opts.profileId,
      createdByActorRef: opts.actorRef,
      storageKey: `profiles/${opts.profileId}/${opts.kind}/${opts.id}`,
      mediaKind: opts.kind,
      contentType: "audio/wav",
      sizeBytes: 8n,
      declaredSha256: "c".repeat(64),
      verifiedSha256: "c".repeat(64),
      uploadStatus: "READY",
      updatedAt: new Date(),
    },
  });
}

function auth(token: string) {
  return { authorization: `Bearer ${token}`, "content-type": "application/json" };
}

async function postDraft(
  token: string,
  body: Record<string, unknown>
) {
  return createRelease(
    new NextRequest("http://localhost/api/releases", {
      method: "POST",
      headers: auth(token),
      body: JSON.stringify(body),
    })
  );
}

function publish(id: string, token: string, extra: Record<string, unknown> = {}) {
  return publishReleaseRoute(
    new NextRequest(`http://localhost/api/releases/${id}/publish`, {
      method: "POST",
      headers: auth(token),
      body: JSON.stringify({ artistProfileId: "profile-a", ...extra }),
    }),
    { params: Promise.resolve({ id }) }
  );
}

describe("G4-B6A HTTP publish activation candidate", { timeout: 60_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    resetHttpPublishEndpointEnabledForTests();
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
    expect(isHttpPublishEndpointEnabled()).toBe(false);
    expect(HTTP_PUBLISH_DEV_ACTIVATION).toBe(false);
  });

  async function open() {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
    return seedActor(client, "moc:actor:a", "profile-a", "did:privy:b6a-a");
  }

  it("11 and 14. client activation flags do not enable HTTP publish", async () => {
    const session = await open();
    const created = await postDraft(session.token, {
      artistProfileId: "profile-a",
      title: "Closed",
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "indie",
      soloCreator: true,
      draftIdempotencyKey: "closed-1",
      tracks: [{ title: "T" }],
    });
    const id = (await created.json()).value.id as string;
    const blocked = await publishReleaseRoute(
      new NextRequest(
        `http://localhost/api/releases/${id}/publish?activateProposedRules=true`,
        {
          method: "POST",
          headers: {
            ...auth(session.token),
            "x-activate-proposed-rules": "1",
            "x-moc-enable-http-publish": "1",
          },
          body: JSON.stringify({
            artistProfileId: "profile-a",
            activateProposedRules: true,
          }),
        }
      ),
      { params: Promise.resolve({ id }) }
    );
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).error).toBe("PUBLISH_HTTP_INACTIVE");
    expect(isHttpPublishEndpointEnabled()).toBe(false);
  });

  it("1, 8, 10, 12, 13. valid DRAFT publishes once, stays immutable, hides MASTER, keeps commerce closed", async () => {
    const session = await open();
    await seedAsset(client!, { id: "m1", profileId: "profile-a", actorRef: "moc:actor:a", kind: "MASTER" });
    await seedAsset(client!, { id: "p1", profileId: "profile-a", actorRef: "moc:actor:a", kind: "PREVIEW" });
    const created = await postDraft(session.token, {
      artistProfileId: "profile-a",
      title: "Ready",
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "indie",
      soloCreator: true,
      draftIdempotencyKey: "ready-1",
      tracks: [{ title: "T", masterMediaAssetId: "m1", previewMediaAssetId: "p1" }],
    });
    const id = (await created.json()).value.id as string;
    const part = await client!.participation.findFirstOrThrow({ where: { releaseId: id } });
    await acceptParticipationConsent(
      {
        participationId: part.id,
        actorRef: "moc:actor:a",
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      client!
    );

    setHttpPublishEndpointEnabledForTests(true);
    const first = await publish(id, session.token, { publishIdempotencyKey: "pub-1" });
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson.value.status).toBe("PUBLISHED");
    expect(firstJson.value.publishedAt).toBeTruthy();
    expect(firstJson.idempotent).toBe(false);
    expect(JSON.stringify(firstJson)).not.toMatch(/storageKey|profiles\//);
    expect(firstJson.value.tokenId ?? null).toBeNull();

    const again = await publish(id, session.token, { publishIdempotencyKey: "pub-1" });
    expect(again.status).toBe(200);
    expect((await again.json()).idempotent).toBe(true);

    const patched = await patchRelease(
      new NextRequest(`http://localhost/api/releases/${id}`, {
        method: "PATCH",
        headers: auth(session.token),
        body: JSON.stringify({ artistProfileId: "profile-a", title: "Changed" }),
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(patched.status).toBe(409);
    expect((await patched.json()).error).toBe("PUBLISHED_IMMUTABLE");

    expect(assessUsdcDepositPolicy(84532).depositsEnabled).toBe(false);
    expect(evaluateSepoliaActivation({ MOC_BASE_SEPOLIA_CHECKOUT_ENABLED: "true" }).checkoutStatus).toBe(
      "BLOCKED"
    );
    expect(evaluateSepoliaActivation({}).accessGranted).toBe(false);
  });

  it("2–7. denies missing media, missing or revoked consent, bad splits, and foreign actors", async () => {
    const session = await open();
    const stranger = await seedActor(client!, "moc:actor:z", "profile-z", "did:privy:b6a-z");
    await seedAsset(client!, { id: "m1", profileId: "profile-a", actorRef: "moc:actor:a", kind: "MASTER" });
    await seedAsset(client!, { id: "p1", profileId: "profile-a", actorRef: "moc:actor:a", kind: "PREVIEW" });

    async function draft(key: string, tracks: unknown[], solo = true) {
      const res = await postDraft(session.token, {
        artistProfileId: "profile-a",
        title: key,
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        soloCreator: solo,
        draftIdempotencyKey: key,
        tracks,
        collaborators: solo
          ? undefined
          : [{ name: "A", role: "composer", percentage: 40, actorRef: "moc:actor:a" }],
      });
      expect(res.status).toBe(200);
      return (await res.json()).value.id as string;
    }

    setHttpPublishEndpointEnabledForTests(true);

    const noMaster = await draft("no-master", [{ title: "T", previewMediaAssetId: "p1" }]);
    const partMaster = await client!.participation.findFirstOrThrow({ where: { releaseId: noMaster } });
    await acceptParticipationConsent(
      { participationId: partMaster.id, actorRef: "moc:actor:a", statementId: OWNER_SELF_CONSENT_STATEMENT_ID },
      client!
    );
    expect((await publish(noMaster, session.token)).status).toBe(422);

    const noPreview = await draft("no-preview", [{ title: "T", masterMediaAssetId: "m1" }]);
    const partPreview = await client!.participation.findFirstOrThrow({ where: { releaseId: noPreview } });
    await acceptParticipationConsent(
      { participationId: partPreview.id, actorRef: "moc:actor:a", statementId: OWNER_SELF_CONSENT_STATEMENT_ID },
      client!
    );
    expect((await publish(noPreview, session.token)).status).toBe(422);

    const noConsent = await draft("no-consent", [
      { title: "T", masterMediaAssetId: "m1", previewMediaAssetId: "p1" },
    ]);
    expect((await publish(noConsent, session.token)).status).toBe(422);

    const revokedId = await draft("revoked", [
      { title: "T", masterMediaAssetId: "m1", previewMediaAssetId: "p1" },
    ]);
    const partRevoked = await client!.participation.findFirstOrThrow({ where: { releaseId: revokedId } });
    await acceptParticipationConsent(
      { participationId: partRevoked.id, actorRef: "moc:actor:a", statementId: OWNER_SELF_CONSENT_STATEMENT_ID },
      client!
    );
    await revokeParticipationConsent({ participationId: partRevoked.id, actorRef: "moc:actor:a" }, client!);
    expect((await publish(revokedId, session.token)).status).toBe(422);

    const badSplit = await draft(
      "bad-split",
      [{ title: "T", masterMediaAssetId: "m1", previewMediaAssetId: "p1" }],
      false
    );
    await client!.participation.updateMany({
      where: { releaseId: badSplit },
      data: { actorRef: "moc:actor:a", revenueSharePercent: 40, revenueShareBps: 4_000 },
    });
    const partSplit = await client!.participation.findFirstOrThrow({ where: { releaseId: badSplit } });
    await acceptParticipationConsent(
      { participationId: partSplit.id, actorRef: "moc:actor:a", statementId: OWNER_SELF_CONSENT_STATEMENT_ID },
      client!
    );
    expect((await publish(badSplit, session.token)).status).toBe(422);

    const owned = await draft("owned", [
      { title: "T", masterMediaAssetId: "m1", previewMediaAssetId: "p1" },
    ]);
    const foreign = await publishReleaseRoute(
      new NextRequest(`http://localhost/api/releases/${owned}/publish`, {
        method: "POST",
        headers: auth(stranger.token),
        body: JSON.stringify({ artistProfileId: "profile-z" }),
      }),
      { params: Promise.resolve({ id: owned }) }
    );
    expect(foreign.status).toBe(404);
  });

  it("9. concurrent publish yields a single transition", async () => {
    const session = await open();
    await seedAsset(client!, { id: "m1", profileId: "profile-a", actorRef: "moc:actor:a", kind: "MASTER" });
    await seedAsset(client!, { id: "p1", profileId: "profile-a", actorRef: "moc:actor:a", kind: "PREVIEW" });
    const created = await postDraft(session.token, {
      artistProfileId: "profile-a",
      title: "Race",
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "indie",
      soloCreator: true,
      draftIdempotencyKey: "race-1",
      tracks: [{ title: "T", masterMediaAssetId: "m1", previewMediaAssetId: "p1" }],
    });
    const id = (await created.json()).value.id as string;
    const part = await client!.participation.findFirstOrThrow({ where: { releaseId: id } });
    await acceptParticipationConsent(
      { participationId: part.id, actorRef: "moc:actor:a", statementId: OWNER_SELF_CONSENT_STATEMENT_ID },
      client!
    );
    setHttpPublishEndpointEnabledForTests(true);
    const [left, right] = await Promise.all([
      publish(id, session.token, { publishIdempotencyKey: "race-pub" }),
      publish(id, session.token, { publishIdempotencyKey: "race-pub" }),
    ]);
    const payloads = await Promise.all([left.json(), right.json()]);
    const transitions = payloads.filter((p) => p.ok === true && p.idempotent === false);
    expect(transitions.length).toBeLessThanOrEqual(1);
    const row = await client!.musicRelease.findUniqueOrThrow({ where: { id } });
    expect(row.status).toBe("PUBLISHED");
    expect(payloads.filter((p) => p.ok === true).length).toBeGreaterThanOrEqual(1);
  });

  it("development env alone does not activate while the server constant is false", () => {
    const env = process.env as Record<string, string | undefined>;
    const previous = env.NODE_ENV;
    const previousFlag = env.MOC_HTTP_PUBLISH_DEV;
    env.NODE_ENV = "development";
    env.MOC_HTTP_PUBLISH_DEV = "1";
    env.NEXT_PUBLIC_MOC_HTTP_PUBLISH = "1";
    try {
      expect(isHttpPublishEndpointEnabled()).toBe(false);
      env.NODE_ENV = "production";
      expect(isHttpPublishEndpointEnabled()).toBe(false);
    } finally {
      env.NODE_ENV = previous;
      if (previousFlag == null) delete env.MOC_HTTP_PUBLISH_DEV;
      else env.MOC_HTTP_PUBLISH_DEV = previousFlag;
      delete env.NEXT_PUBLIC_MOC_HTTP_PUBLISH;
    }
  });
});
