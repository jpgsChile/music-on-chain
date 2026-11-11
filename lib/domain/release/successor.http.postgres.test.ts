import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { issueActorSession } from "@/lib/auth/actorSession";
import { installPrismaClient } from "@/lib/db";
import { HTTP_PUBLISH_DEV_ACTIVATION } from "@/lib/domain/release/publishActivation";
import { POST as publishReleaseRoute } from "@/app/api/releases/[id]/publish/route";
import { POST as createSuccessor } from "@/app/api/releases/[id]/versions/route";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";

async function seed(client: PrismaClient) {
  await client.actor.create({ data: { actorRef: "moc:actor:a" } });
  await client.artistProfile.create({
    data: { id: "profile-a", actorRef: "moc:actor:a", artisticName: "A" },
  });
  await client.identityBinding.create({
    data: { issuer: "privy", subject: "did:privy:b8-a", actorRef: "moc:actor:a", status: "VIGENTE" },
  });
  await client.actor.create({ data: { actorRef: "moc:actor:z" } });
  await client.artistProfile.create({
    data: { id: "profile-z", actorRef: "moc:actor:z", artisticName: "Z" },
  });
  await client.identityBinding.create({
    data: { issuer: "privy", subject: "did:privy:b8-z", actorRef: "moc:actor:z", status: "VIGENTE" },
  });
  const work = await client.musicalWork.create({
    data: { actorRef: "moc:actor:a", title: "Obra" },
  });
  const origin = await client.musicRelease.create({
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
  const session = await issueActorSession(
    { actorRef: "moc:actor:a", issuer: "privy", subject: "did:privy:b8-a" },
    client
  );
  const stranger = await issueActorSession(
    { actorRef: "moc:actor:z", issuer: "privy", subject: "did:privy:b8-z" },
    client
  );
  return { origin, token: session.token, stranger: stranger.token, workId: work.id };
}

function post(id: string, token: string | null, body: Record<string, unknown>) {
  return createSuccessor(
    new NextRequest(`http://localhost/api/releases/${id}/versions`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        ...(token ? { authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(body),
    }),
    { params: Promise.resolve({ id }) }
  );
}

describe("G4-B8 successor HTTP", { timeout: 60_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  it("authenticates, replays, and refuses client authority, foreign actors, and drafts", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
    const { origin, token, stranger, workId } = await seed(client);

    const unauth = await post(origin.id, null, {
      artistProfileId: "profile-a",
      draftIdempotencyKey: "k1",
    });
    expect(unauth.status).toBe(401);

    const authority = await post(origin.id, token, {
      artistProfileId: "profile-a",
      draftIdempotencyKey: "k1",
      version: 99,
    });
    expect(authority.status).toBe(400);
    expect((await authority.json()).error).toBe("CLIENT_AUTHORITY_REJECTED");
    expect(await client.musicRelease.count({ where: { supersedesReleaseId: origin.id } })).toBe(0);

    const created = await post(origin.id, token, {
      artistProfileId: "profile-a",
      draftIdempotencyKey: "k1",
    });
    expect(created.status).toBe(200);
    const first = await created.json();
    expect(first.idempotent).toBe(false);
    expect(first.value.status).toBe("DRAFT");
    expect(first.value.version).toBe(2);
    expect(first.value.supersedesReleaseId).toBe(origin.id);
    expect(first.value.tokenId ?? null).toBeNull();
    expect(JSON.stringify(first)).not.toContain("storageKey");

    const replay = await post(origin.id, token, {
      artistProfileId: "profile-a",
      draftIdempotencyKey: "k1",
    });
    expect(replay.status).toBe(200);
    const second = await replay.json();
    expect(second.idempotent).toBe(true);
    expect(second.value.id).toBe(first.value.id);

    const foreign = await post(origin.id, stranger, {
      artistProfileId: "profile-z",
      draftIdempotencyKey: "k-foreign",
    });
    expect(foreign.status).toBe(404);

    const draft = await client.musicRelease.create({
      data: {
        workId,
        actorRef: "moc:actor:a",
        artistProfileId: "profile-a",
        title: "Borrador",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        status: "DRAFT",
      },
    });
    const fromDraft = await post(draft.id, token, {
      artistProfileId: "profile-a",
      draftIdempotencyKey: "k-draft",
    });
    expect(fromDraft.status).toBe(409);
    expect((await fromDraft.json()).error).toBe("ORIGIN_NOT_PUBLISHED");

    expect(HTTP_PUBLISH_DEV_ACTIVATION).toBe(false);
    const publish = await publishReleaseRoute(
      new NextRequest(`http://localhost/api/releases/${first.value.id}/publish`, {
        method: "POST",
        headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
        body: JSON.stringify({ artistProfileId: "profile-a" }),
      }),
      { params: Promise.resolve({ id: first.value.id as string }) }
    );
    expect(publish.status).toBe(403);
    expect((await publish.json()).error).toBe("PUBLISH_HTTP_INACTIVE");
    const stored = await client.musicRelease.findUniqueOrThrow({ where: { id: origin.id } });
    expect(stored.status).toBe("PUBLISHED");
    expect(stored.version).toBe(1);
  });
});
