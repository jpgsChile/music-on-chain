/**
 * G5-B3A — CLIENT_AUTHORITY_REJECTED on DRAFT POST/PATCH.
 * Uses actual Next route handlers; isolated PGlite (existing G4/G5 HTTP infra).
 */
import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { issueActorSession } from "@/lib/auth/actorSession";
import { installPrismaClient } from "@/lib/db";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { POST as createRelease } from "@/app/api/releases/route";
import { PATCH as patchRelease, GET as getRelease } from "@/app/api/releases/[id]/route";
import { POST as createSuccessor } from "@/app/api/releases/[id]/versions/route";
import { POST as publishReleaseRoute } from "@/app/api/releases/[id]/publish/route";
import {
  HTTP_PUBLISH_DEV_ACTIVATION,
  resetHttpPublishEndpointEnabledForTests,
  resetPublishPolicyAcceptedForTests,
} from "./publishActivation";
import {
  RELEASE_CLIENT_AUTHORITY_FIELDS,
  hasClientAuthorityFields,
} from "./clientAuthority";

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

function authHeaders(token: string) {
  return {
    authorization: `Bearer ${token}`,
    "content-type": "application/json",
  };
}

function draftBody(overrides: Record<string, unknown> = {}) {
  return {
    artistProfileId: "profile-a",
    title: "Authority Song",
    releaseType: "SINGLE",
    language: "es",
    primaryGenre: "indie",
    soloCreator: true,
    primaryDisplayName: "A",
    tracks: [{ title: "T1", version: "Original" }],
    draftIdempotencyKey: "b3a-draft-1",
    ...overrides,
  };
}

async function postDraft(token: string | null, body: Record<string, unknown>) {
  return createRelease(
    new NextRequest("http://localhost/api/releases", {
      method: "POST",
      headers: token
        ? authHeaders(token)
        : { "content-type": "application/json" },
      body: JSON.stringify(body),
    })
  );
}

async function patchDraft(
  id: string,
  token: string | null,
  body: Record<string, unknown>
) {
  return patchRelease(
    new NextRequest(`http://localhost/api/releases/${id}`, {
      method: "PATCH",
      headers: token
        ? authHeaders(token)
        : { "content-type": "application/json" },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  );
}

describe("G5-B3A client authority HTTP", { timeout: 60_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    resetHttpPublishEndpointEnabledForTests();
    resetPublishPolicyAcceptedForTests();
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  it("positive DRAFT paths, nested fields, idempotency, and publish OFF", async () => {
    expect(HTTP_PUBLISH_DEV_ACTIVATION).toBe(false);

    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
    const a = await seedActorProfile(client, "moc:actor:a", "profile-a", "did:privy:b3a-a");

    const first = await postDraft(a.token, draftBody());
    expect(first.status).toBe(200);
    const firstJson = await first.json();
    expect(firstJson.ok).toBe(true);
    expect(firstJson.value.status).toBe("DRAFT");
    expect(firstJson.value.version).toBe(1);
    expect(firstJson.value.actorRef).toBe("moc:actor:a");
    expect(firstJson.idempotent).toBe(false);
    const releaseId = firstJson.value.id as string;

    const replay = await postDraft(a.token, draftBody());
    expect(replay.status).toBe(200);
    const replayJson = await replay.json();
    expect(replayJson.idempotent).toBe(true);
    expect(replayJson.value.id).toBe(releaseId);

    const nestedVersion = await postDraft(
      a.token,
      draftBody({
        draftIdempotencyKey: "b3a-nested-version",
        tracks: [{ title: "Radio", version: "Radio Edit" }],
      })
    );
    expect(nestedVersion.status).toBe(200);
    const nestedVersionJson = await nestedVersion.json();
    expect(nestedVersionJson.value.tracks[0].version).toBe("Radio Edit");

    const nestedActor = await postDraft(
      a.token,
      draftBody({
        draftIdempotencyKey: "b3a-nested-actor",
        soloCreator: false,
        collaborators: [
          {
            name: "Collab",
            email: "c@example.com",
            actorRef: "moc:actor:a",
            role: "composer",
            percentage: 100,
          },
        ],
      })
    );
    expect(nestedActor.status).toBe(200);
    const nestedActorJson = await nestedActor.json();
    expect(nestedActorJson.ok).toBe(true);
    expect(
      nestedActorJson.value.participations.some(
        (p: { actorRef: string | null }) => p.actorRef === "moc:actor:a"
      )
    ).toBe(true);

    const patched = await patchDraft(releaseId, a.token, {
      artistProfileId: "profile-a",
      title: "Patched Title",
      tracks: [{ title: "T1", version: "Remix" }],
    });
    expect(patched.status).toBe(200);
    const patchedJson = await patched.json();
    expect(patchedJson.value.title).toBe("Patched Title");
    expect(patchedJson.value.tracks[0].version).toBe("Remix");
    expect(patchedJson.value.status).toBe("DRAFT");

    const publishBlocked = await publishReleaseRoute(
      new NextRequest(`http://localhost/api/releases/${releaseId}/publish`, {
        method: "POST",
        headers: authHeaders(a.token),
        body: JSON.stringify({ artistProfileId: "profile-a" }),
      }),
      { params: Promise.resolve({ id: releaseId }) }
    );
    expect(publishBlocked.status).toBe(403);
    expect((await publishBlocked.json()).error).toBe("PUBLISH_HTTP_INACTIVE");
  });

  it("rejects each reserved field on POST and PATCH; null/false/0/\"\"; no mutation", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
    const a = await seedActorProfile(client, "moc:actor:a", "profile-a", "did:privy:b3a-rej");

    const clean = await postDraft(
      a.token,
      draftBody({ draftIdempotencyKey: "b3a-clean-base", title: "Keep Me" })
    );
    expect(clean.status).toBe(200);
    const cleanJson = await clean.json();
    const releaseId = cleanJson.value.id as string;
    const beforeCount = await client.musicRelease.count();
    const beforeWorkCount = await client.musicalWork.count();

    const sentinelValues = [null, false, 0, "", "forged"] as const;

    for (const field of RELEASE_CLIENT_AUTHORITY_FIELDS) {
      for (const value of sentinelValues) {
        const postRes = await postDraft(
          a.token,
          draftBody({
            draftIdempotencyKey: `b3a-post-${field}-${String(value)}`,
            [field]: value,
          })
        );
        expect(postRes.status).toBe(400);
        expect(await postRes.json()).toEqual({
          ok: false,
          error: "CLIENT_AUTHORITY_REJECTED",
        });
        expect(hasClientAuthorityFields({ [field]: value })).toBe(true);

        const patchRes = await patchDraft(releaseId, a.token, {
          artistProfileId: "profile-a",
          title: "Should Not Apply",
          [field]: value,
        });
        expect(patchRes.status).toBe(400);
        expect(await patchRes.json()).toEqual({
          ok: false,
          error: "CLIENT_AUTHORITY_REJECTED",
        });
      }
    }

    const multi = await postDraft(
      a.token,
      draftBody({
        draftIdempotencyKey: "b3a-multi",
        actorRef: "x",
        status: "PUBLISHED",
        version: 9,
      })
    );
    expect(multi.status).toBe(400);
    expect((await multi.json()).error).toBe("CLIENT_AUTHORITY_REJECTED");

    expect(await client.musicRelease.count()).toBe(beforeCount);
    expect(await client.musicalWork.count()).toBe(beforeWorkCount);

    const unchanged = await client.musicRelease.findUniqueOrThrow({
      where: { id: releaseId },
    });
    expect(unchanged.title).toBe("Keep Me");
    expect(unchanged.status).toBe("DRAFT");
    expect(unchanged.version).toBe(1);
    expect(unchanged.tokenId).toBeNull();
    expect(unchanged.publishedAt).toBeNull();

    const afterReject = await postDraft(
      a.token,
      draftBody({ draftIdempotencyKey: "b3a-after-reject", title: "After Reject" })
    );
    expect(afterReject.status).toBe(200);
    expect((await afterReject.json()).value.title).toBe("After Reject");
  });

  it("preserves 401 anonymous and cross-profile denial; versions authority unchanged", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
    const a = await seedActorProfile(client, "moc:actor:a", "profile-a", "did:privy:b3a-sec-a");
    const b = await seedActorProfile(client, "moc:actor:b", "profile-b", "did:privy:b3a-sec-b");

    const anon = await postDraft(null, draftBody({ draftIdempotencyKey: "b3a-anon" }));
    expect(anon.status).toBe(401);

    const owned = await postDraft(
      a.token,
      draftBody({ draftIdempotencyKey: "b3a-owned", title: "Owned" })
    );
    expect(owned.status).toBe(200);
    const ownedId = (await owned.json()).value.id as string;

    const foreignPost = await postDraft(
      a.token,
      draftBody({
        artistProfileId: "profile-b",
        draftIdempotencyKey: "b3a-foreign-post",
      })
    );
    expect([403, 404]).toContain(foreignPost.status);
    expect((await foreignPost.json()).error).not.toBe("CLIENT_AUTHORITY_REJECTED");

    const foreignPatch = await patchDraft(ownedId, b.token, {
      artistProfileId: "profile-a",
      title: "Hijack",
    });
    expect([403, 404]).toContain(foreignPatch.status);

    const foreignPatchWithAuth = await patchDraft(ownedId, b.token, {
      artistProfileId: "profile-a",
      title: "Hijack",
      status: "PUBLISHED",
    });
    // AuthZ precedes authority reject for DRAFT PATCH — no leak via CLIENT_AUTHORITY_REJECTED
    expect([403, 404]).toContain(foreignPatchWithAuth.status);
    expect((await foreignPatchWithAuth.json()).error).not.toBe("CLIENT_AUTHORITY_REJECTED");

    const work = await client.musicalWork.create({
      data: { actorRef: "moc:actor:a", title: "Obra" },
    });
    const published = await client.musicRelease.create({
      data: {
        workId: work.id,
        actorRef: "moc:actor:a",
        artistProfileId: "profile-a",
        title: "Publicada",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        status: "PUBLISHED",
        publishedAt: new Date(),
        version: 1,
      },
    });

    const versionsAuthority = await createSuccessor(
      new NextRequest(`http://localhost/api/releases/${published.id}/versions`, {
        method: "POST",
        headers: authHeaders(a.token),
        body: JSON.stringify({
          artistProfileId: "profile-a",
          draftIdempotencyKey: "b3a-ver-auth",
          version: 99,
        }),
      }),
      { params: Promise.resolve({ id: published.id }) }
    );
    expect(versionsAuthority.status).toBe(400);
    expect((await versionsAuthority.json()).error).toBe("CLIENT_AUTHORITY_REJECTED");
    expect(
      await client.musicRelease.count({ where: { supersedesReleaseId: published.id } })
    ).toBe(0);

    const versionsOk = await createSuccessor(
      new NextRequest(`http://localhost/api/releases/${published.id}/versions`, {
        method: "POST",
        headers: authHeaders(a.token),
        body: JSON.stringify({
          artistProfileId: "profile-a",
          draftIdempotencyKey: "b3a-ver-ok",
        }),
      }),
      { params: Promise.resolve({ id: published.id }) }
    );
    expect(versionsOk.status).toBe(200);
    const versionsJson = await versionsOk.json();
    expect(versionsJson.value.status).toBe("DRAFT");
    expect(versionsJson.value.version).toBe(2);

    const getOwned = await getRelease(
      new NextRequest(
        `http://localhost/api/releases/${ownedId}?artistProfileId=profile-a`,
        { headers: authHeaders(a.token) }
      ),
      { params: Promise.resolve({ id: ownedId }) }
    );
    expect(getOwned.status).toBe(200);
  });
});
