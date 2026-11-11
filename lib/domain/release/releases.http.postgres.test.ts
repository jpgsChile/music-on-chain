import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { issueActorSession } from "@/lib/auth/actorSession";
import { installPrismaClient } from "@/lib/db";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { GET as listReleases, POST as createRelease } from "@/app/api/releases/route";
import {
  GET as getRelease,
  PATCH as patchRelease,
} from "@/app/api/releases/[id]/route";
import { POST as publishReleaseRoute } from "@/app/api/releases/[id]/publish/route";
import {
  resetHttpPublishEndpointEnabledForTests,
  resetPublishPolicyAcceptedForTests,
  setHttpPublishEndpointEnabledForTests,
  setPublishPolicyAcceptedForTests,
} from "./publishActivation";
import { persistMusicRelease } from "@/lib/domain/releaseRepository";

async function seedActorProfile(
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
  opts: { id: string; profileId: string; actorRef: string; kind: string }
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
      declaredSha256: "a".repeat(64),
      verifiedSha256: "a".repeat(64),
      uploadStatus: "READY",
      updatedAt: new Date(),
    },
  });
}

function authHeaders(token: string, extra?: Record<string, string>) {
  return {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
    ...extra,
  };
}

describe("G4-B3 releases HTTP — DRAFT-first", { timeout: 60_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    resetPublishPolicyAcceptedForTests();
    resetHttpPublishEndpointEnabledForTests();
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  it("cases 1–4,9,11–14: POST DRAFT idempotent, no publish, no session, reject ephemeral/storageKey, publish blocked", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
    const issued = await seedActorProfile(client, "moc:actor:a", "profile-a", "did:privy:b3-a");

    const unauth = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          artistProfileId: "profile-a",
          title: "X",
          draftIdempotencyKey: "k0",
          tracks: [{ title: "T" }],
        }),
      })
    );
    expect(unauth.status).toBe(401);

    const baseBody = {
      artistProfileId: "profile-a",
      title: "Draft Song",
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "indie",
      soloCreator: true,
      primaryDisplayName: "A",
      tracks: [{ title: "T1" }],
      draftIdempotencyKey: "draft-http-1",
    };

    const first = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: authHeaders(issued.token),
        body: JSON.stringify(baseBody),
      })
    );
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson.ok).toBe(true);
    expect(firstJson.value.status).toBe("DRAFT");
    expect(firstJson.value.publishedAt).toBeNull();
    expect(firstJson.idempotent).toBe(false);
    // 4 — no commercial unlock fields
    expect(firstJson.value.checkoutEnabled).toBeUndefined();
    expect(firstJson.fanUnlocked).toBeUndefined();

    const dup = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: authHeaders(issued.token),
        body: JSON.stringify(baseBody),
      })
    );
    const dupJson = await dup.json();
    expect(dupJson.value.id).toBe(firstJson.value.id);
    expect(dupJson.idempotent).toBe(true);
    expect(dupJson.value.status).toBe("DRAFT");

    const blobReject = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: authHeaders(issued.token),
        body: JSON.stringify({
          ...baseBody,
          draftIdempotencyKey: "blob-1",
          tracks: [{ title: "T", previewUrl: "blob:http://localhost/x" }],
        }),
      })
    );
    expect(blobReject.status).toBe(400);
    expect((await blobReject.json()).error).toBe("EPHEMERAL_MEDIA_REF");

    const dataReject = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: authHeaders(issued.token),
        body: JSON.stringify({
          ...baseBody,
          draftIdempotencyKey: "data-1",
          coverUrl: "data:image/png;base64,aaa",
        }),
      })
    );
    expect(dataReject.status).toBe(400);

    const storageReject = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: authHeaders(issued.token),
        body: JSON.stringify({
          ...baseBody,
          draftIdempotencyKey: "sk-1",
          storageKey: "profiles/profile-a/MASTER/x",
        }),
      })
    );
    expect(storageReject.status).toBe(400);
    expect((await storageReject.json()).error).toBe("STORAGE_KEY_NOT_AUTHORITY");

    const publishBlocked = await publishReleaseRoute(
      new NextRequest(`http://localhost/api/releases/${firstJson.value.id}/publish`, {
        method: "POST",
        headers: authHeaders(issued.token, {
          "x-activate-proposed-rules": "1",
          "x-moc-g4-publish-accepted": "1",
        }),
        body: JSON.stringify({
          artistProfileId: "profile-a",
          activateProposedRules: true,
        }),
      }),
      { params: Promise.resolve({ id: firstJson.value.id }) }
    );
    expect(publishBlocked.status).toBe(403);
    const pubJson = await publishBlocked.json();
    expect(pubJson.error).toBe("PUBLISH_HTTP_INACTIVE");
    expect(pubJson.clientBypassIgnored).toBe(true);

    const stillDraft = await client.musicRelease.findUniqueOrThrow({
      where: { id: firstJson.value.id },
    });
    expect(stillDraft.status).toBe("DRAFT");
    expect(stillDraft.publishedAt).toBeNull();
  });

  it("cases 5–8,10,15: GET/PATCH ownership, PUBLISHED immutable, foreign media, no MASTER secrets", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
    const a = await seedActorProfile(client, "moc:actor:a", "profile-a", "did:privy:b3-own-a");
    const b = await seedActorProfile(client, "moc:actor:b", "profile-b", "did:privy:b3-own-b");
    await seedAsset(client, {
      id: "master-a",
      profileId: "profile-a",
      actorRef: "moc:actor:a",
      kind: "MASTER",
    });
    await seedAsset(client, {
      id: "master-b",
      profileId: "profile-b",
      actorRef: "moc:actor:b",
      kind: "MASTER",
    });

    const created = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: authHeaders(a.token),
        body: JSON.stringify({
          artistProfileId: "profile-a",
          title: "Mine",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "pop",
          soloCreator: true,
          draftIdempotencyKey: "own-1",
          tracks: [{ title: "T", masterMediaAssetId: "master-a" }],
        }),
      })
    );
    const mine = (await created.json()).value;

    const listed = await listReleases(
      new NextRequest("http://localhost/api/releases?artistProfileId=profile-a", {
        headers: authHeaders(a.token),
      })
    );
    const listedJson = await listed.json();
    expect(listedJson.value.some((r: { id: string }) => r.id === mine.id)).toBe(true);
    expect(JSON.stringify(listedJson)).not.toMatch(/storageKey|profiles\/profile/);

    const foreignList = await listReleases(
      new NextRequest("http://localhost/api/releases?artistProfileId=profile-a", {
        headers: authHeaders(b.token),
      })
    );
    expect(foreignList.status).toBeGreaterThanOrEqual(403);

    const foreignGet = await getRelease(
      new NextRequest(
        `http://localhost/api/releases/${mine.id}?artistProfileId=profile-b`,
        { headers: authHeaders(b.token) }
      ),
      { params: Promise.resolve({ id: mine.id }) }
    );
    expect(foreignGet.status).toBe(404);

    const patched = await patchRelease(
      new NextRequest(`http://localhost/api/releases/${mine.id}`, {
        method: "PATCH",
        headers: authHeaders(a.token),
        body: JSON.stringify({
          artistProfileId: "profile-a",
          title: "Mine Edited",
        }),
      }),
      { params: Promise.resolve({ id: mine.id }) }
    );
    expect(patched.status).toBe(200);
    expect((await patched.json()).value.title).toBe("Mine Edited");

    await client.musicRelease.update({
      where: { id: mine.id },
      data: { status: "PUBLISHED", publishedAt: new Date() },
    });
    const patchPub = await patchRelease(
      new NextRequest(`http://localhost/api/releases/${mine.id}`, {
        method: "PATCH",
        headers: authHeaders(a.token),
        body: JSON.stringify({ artistProfileId: "profile-a", title: "Nope" }),
      }),
      { params: Promise.resolve({ id: mine.id }) }
    );
    expect(patchPub.status).toBe(409);
    expect((await patchPub.json()).error).toBe("PUBLISHED_IMMUTABLE");

    const foreignMedia = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: authHeaders(a.token),
        body: JSON.stringify({
          artistProfileId: "profile-a",
          title: "Steal",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "pop",
          soloCreator: true,
          draftIdempotencyKey: "foreign-media",
          tracks: [{ title: "T", masterMediaAssetId: "master-b" }],
        }),
      })
    );
    expect(foreignMedia.status).toBe(403);
  });

  it("cases 16–18: legacy PUBLISHED readable when unambiguous; ambiguous not assigned; no auto-publish", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
    const a = await seedActorProfile(client, "moc:actor:leg", "profile-leg", "did:privy:b3-leg");

    const legacy = await persistMusicRelease({
      actorRef: "moc:actor:leg",
      primaryDisplayName: "Legacy",
      title: "Old Hit",
      releaseType: "single",
      language: "es",
      primaryGenre: "folk",
      secondaryGenre: "",
      description: "",
      coverUrl: null,
      soloCreator: true,
      collaborators: [],
      pricingModels: [],
      priceUsdc: 0,
      tokenId: null,
      tracks: [
        {
          title: "Old",
          version: "",
          durationSec: 1,
          explicit: false,
          lyrics: "",
          previewUrl: null,
        },
      ],
    });
    expect(legacy.status).toBe("PUBLISHED");
    expect(legacy.artistProfileId).toBeNull();

    const listed = await listReleases(
      new NextRequest("http://localhost/api/releases?artistProfileId=profile-leg", {
        headers: authHeaders(a.token),
      })
    );
    const rows = (await listed.json()).value as { id: string; status: string }[];
    expect(rows.some((r) => r.id === legacy.id && r.status === "PUBLISHED")).toBe(true);

    // Schema enforces ArtistProfile.actorRef @unique (≤1 profile/actor).
    // Ambiguous ownership = foreign actor/profile must not claim legacy null-profile rows.
    const foreign = await seedActorProfile(
      client,
      "moc:actor:other",
      "profile-other",
      "did:privy:b3-other"
    );
    const claim = await getRelease(
      new NextRequest(
        `http://localhost/api/releases/${legacy.id}?artistProfileId=profile-other`,
        { headers: authHeaders(foreign.token) }
      ),
      { params: Promise.resolve({ id: legacy.id }) }
    );
    expect(claim.status).toBe(404);

    // 18 — HTTP POST never returns PUBLISHED
    const post = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: authHeaders(a.token),
        body: JSON.stringify({
          artistProfileId: "profile-leg",
          title: "New Draft",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "folk",
          soloCreator: true,
          draftIdempotencyKey: "no-auto-pub",
          tracks: [{ title: "N" }],
        }),
      })
    );
    const postJson = await post.json();
    expect(postJson.value.status).toBe("DRAFT");
    expect(postJson.value.publishedAt).toBeNull();
  });

  it("publish HTTP stays inactive; even with B6 test enablement client consent hash is rejected", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
    const a = await seedActorProfile(client, "moc:actor:g", "profile-g", "did:privy:b3-g");
    const created = await createRelease(
      new NextRequest("http://localhost/api/releases", {
        method: "POST",
        headers: authHeaders(a.token),
        body: JSON.stringify({
          artistProfileId: "profile-g",
          title: "G",
          releaseType: "SINGLE",
          language: "es",
          primaryGenre: "x",
          soloCreator: true,
          draftIdempotencyKey: "g1",
          tracks: [{ title: "T" }],
        }),
      })
    );
    const id = (await created.json()).value.id;
    resetHttpPublishEndpointEnabledForTests();
    resetPublishPolicyAcceptedForTests();
    const blocked = await publishReleaseRoute(
      new NextRequest(`http://localhost/api/releases/${id}/publish?activateProposedRules=true`, {
        method: "POST",
        headers: authHeaders(a.token),
        body: JSON.stringify({
          artistProfileId: "profile-g",
          activateProposedRules: true,
          ownerSelfConsentHash: "c".repeat(64),
        }),
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(blocked.status).toBe(403);
    expect((await blocked.json()).error).toBe("PUBLISH_HTTP_INACTIVE");

    // Simulate B6 HTTP enablement only for the client-hash rejection path.
    setHttpPublishEndpointEnabledForTests(true);
    setPublishPolicyAcceptedForTests(true);
    const withClientHash = await publishReleaseRoute(
      new NextRequest(`http://localhost/api/releases/${id}/publish`, {
        method: "POST",
        headers: authHeaders(a.token),
        body: JSON.stringify({
          artistProfileId: "profile-g",
          ownerSelfConsentHash: "c".repeat(64),
        }),
      }),
      { params: Promise.resolve({ id }) }
    );
    expect(withClientHash.status).toBe(400);
    expect((await withClientHash.json()).error).toBe("CLIENT_CONSENT_HASH_REJECTED");
    resetHttpPublishEndpointEnabledForTests();
    resetPublishPolicyAcceptedForTests();
  });
});
