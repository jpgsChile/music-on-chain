import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { NextRequest } from "next/server";
import pg from "pg";
import { POST as postIdentitySession } from "@/app/api/identity/session/route";
import { GET, POST } from "@/app/api/studio/sovereignty/route";
import { hashSessionToken, issueActorSession } from "@/lib/auth/actorSession";
import { C_BIND_PROFILE } from "@/lib/c-bind/contract";
import { createCBindEngine } from "@/lib/c-bind/engine";
import { PRIVY_ISSUER } from "@/lib/c-bind/fromPrivy";
import { createPrismaCBindStore } from "@/lib/c-bind/prismaStore";
import { provisionThenBind } from "@/lib/c-bind/session";
import { installPrismaClient } from "@/lib/db";
import {
  acquireEphemeralPostgres,
  currentEphemeralPostgresUrl,
  ensureP3Schema,
  releaseEphemeralPostgres,
} from "@/lib/domain/sovereignty/p3Postgres";
import { resetStudioRateLimit } from "@/lib/domain/sovereignty/rateLimit";

const PROOF = { sufficient: true as const };
const globalPrisma = globalThis as { prisma?: PrismaClient };
const URL = "http://localhost/api/studio/sovereignty";

async function bind(client: PrismaClient, subject: string) {
  const result = await provisionThenBind(createPrismaCBindStore(client), {
    authSubject: { issuer: PRIVY_ISSUER, subject },
    proof: PROOF,
  });
  if (!result.ok) throw new Error(result.error);
  return result.value.actorRef;
}

function cookieFor(token: string) {
  return `moc_actor_session=${token}`;
}

function post(actorCookie: string, body: unknown) {
  return new NextRequest(URL, {
    method: "POST",
    headers: { cookie: actorCookie, "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

describe("session authority after binding revocation on ephemeral PostgreSQL", () => {
  let prior: PrismaClient | undefined;
  let pool: pg.Pool | undefined;
  let prisma: PrismaClient | undefined;
  let artist = "";
  let collaborator = "";
  let collaboratorToken = "";
  let claimId = "";
  let versionHash = "";

  beforeAll(async () => {
    prior = globalPrisma.prisma;
    await acquireEphemeralPostgres();
    await ensureP3Schema();
    pool = new pg.Pool({ connectionString: currentEphemeralPostgresUrl(), max: 4 });
    prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
    installPrismaClient(prisma);
    resetStudioRateLimit();
    artist = await bind(prisma, "did:privy:h1-artist");
    collaborator = await bind(prisma, "did:privy:h1-collaborator");
    const issued = await issueActorSession(
      { actorRef: collaborator, issuer: PRIVY_ISSUER, subject: "did:privy:h1-collaborator" },
      prisma
    );
    collaboratorToken = issued.token;
    const artistSession = await issueActorSession(
      { actorRef: artist, issuer: PRIVY_ISSUER, subject: "did:privy:h1-artist" },
      prisma
    );
    const declared = await POST(
      post(cookieFor(artistSession.token), {
        action: "declare",
        objectKind: "music_release",
        objectId: `h1-${Date.now()}`,
        kind: "composition",
        statement: "H1-WORK",
      })
    );
    expect(declared.status).toBe(200);
    const claim = (await declared.json()).value.claim as { id: string; versionHash: string };
    claimId = claim.id;
    versionHash = claim.versionHash;
    expect(
      (await POST(post(cookieFor(artistSession.token), { action: "invite", claimId, parties: [collaborator] }))).status
    ).toBe(200);
  }, 120_000);

  afterAll(async () => {
    installPrismaClient(prior as PrismaClient);
    await prisma?.$disconnect();
    await pool?.end();
    await releaseEphemeralPostgres();
  }, 30_000);

  it("rejects consent after revoke while the session hash remains and writes nothing", async () => {
    const client = prisma!;
    const cookie = cookieFor(collaboratorToken);
    expect((await GET(new NextRequest(URL, { headers: { cookie } }))).status).toBe(200);

    const beforeActors = await client.actor.findMany({ select: { actorRef: true }, orderBy: { actorRef: "asc" } });
    const revoked = await createCBindEngine(createPrismaCBindStore(client)).revoke({
      authSubject: { issuer: PRIVY_ISSUER, subject: "did:privy:h1-collaborator" },
      actorRef: collaborator,
      profileVersion: C_BIND_PROFILE,
    });
    expect(revoked.ok).toBe(true);
    if (!revoked.ok) return;
    expect(revoked.value.bindingStatus).toBe("REVOCADO");

    const sessionRow = await client.actorSession.findUnique({
      where: { tokenHash: hashSessionToken(collaboratorToken) },
    });
    expect(sessionRow?.revokedAt).toBeNull();
    expect(sessionRow?.expiresAt.getTime()).toBeGreaterThan(Date.now());
    expect(sessionRow?.actorRef).toBe(collaborator);

    const consent = await POST(post(cookie, { action: "consent", claimId, payloadHash: versionHash }));
    expect(consent.status).toBe(401);
    expect((await consent.json()).error).toBe("BINDING_REVOKED");
    expect(await client.rightsConsent.count()).toBe(0);
    expect(await client.rightsAgreement.count()).toBe(0);
    expect(await client.actor.findMany({ select: { actorRef: true }, orderBy: { actorRef: "asc" } })).toEqual(beforeActors);
  });

  it("rejects a missing binding, a conflicting subject, a mismatched subject, an expired cookie, and a tampered cookie", async () => {
    const client = prisma!;
    const missingActor = await bind(client, "did:privy:h1-missing");
    const missing = await issueActorSession(
      { actorRef: missingActor, issuer: PRIVY_ISSUER, subject: "did:privy:h1-missing" },
      client
    );
    await client.identityBinding.delete({
      where: { issuer_subject: { issuer: PRIVY_ISSUER, subject: "did:privy:h1-missing" } },
    });
    const missingConsent = await POST(
      post(cookieFor(missing.token), { action: "consent", claimId, payloadHash: versionHash })
    );
    expect(missingConsent.status).toBe(401);
    expect((await missingConsent.json()).error).toBe("UNBOUND_SUBJECT");

    const occupied = await bind(client, "did:privy:h1-occupied");
    const conflict = await createCBindEngine(createPrismaCBindStore(client)).bind({
      authSubject: { issuer: PRIVY_ISSUER, subject: "did:privy:h1-conflict" },
      actorRef: occupied,
      proof: PROOF,
      profileVersion: C_BIND_PROFILE,
    });
    expect(conflict.ok).toBe(false);
    if (conflict.ok) return;
    expect(conflict.error).toBe("CONFLICT");
    const conflictSession = await issueActorSession(
      { actorRef: occupied, issuer: PRIVY_ISSUER, subject: "did:privy:h1-conflict" },
      client
    );
    const conflictConsent = await POST(
      post(cookieFor(conflictSession.token), { action: "consent", claimId, payloadHash: versionHash })
    );
    expect(conflictConsent.status).toBe(401);
    expect((await conflictConsent.json()).error).toBe("UNBOUND_SUBJECT");
    expect(await client.identityBinding.count({ where: { actorRef: occupied, status: "VIGENTE" } })).toBe(1);

    const otherActor = await bind(client, "did:privy:h1-other-subject");
    const mismatched = await issueActorSession(
      { actorRef: occupied, issuer: PRIVY_ISSUER, subject: "did:privy:h1-other-subject" },
      client
    );
    const mismatchConsent = await POST(
      post(cookieFor(mismatched.token), { action: "consent", claimId, payloadHash: versionHash })
    );
    expect(mismatchConsent.status).toBe(401);
    expect((await mismatchConsent.json()).error).toBe("SESSION_ACTOR_MISMATCH");
    expect(otherActor).not.toBe(occupied);

    const expired = await issueActorSession(
      { actorRef: occupied, issuer: PRIVY_ISSUER, subject: "did:privy:h1-occupied", ttlMs: -1_000 },
      client
    );
    const expiredConsent = await POST(
      post(cookieFor(expired.token), { action: "consent", claimId, payloadHash: versionHash })
    );
    expect(expiredConsent.status).toBe(401);
    expect((await expiredConsent.json()).error).toBe("UNAUTHENTICATED");

    const tampered = await POST(
      post(cookieFor(`${conflictSession.token}x`), { action: "consent", claimId, payloadHash: versionHash })
    );
    expect(tampered.status).toBe(401);
    expect((await tampered.json()).error).toBe("UNAUTHENTICATED");
    expect(await client.rightsConsent.count()).toBe(0);
    expect(await client.rightsAgreement.count()).toBe(0);
  });

  it("does not let an existing session cookie mint another session", async () => {
    const client = prisma!;
    const before = await client.actorSession.count();
    const response = await postIdentitySession(
      new NextRequest("http://localhost/api/identity/session", {
        method: "POST",
        headers: { cookie: cookieFor(collaboratorToken), "content-type": "application/json" },
        body: "{}",
      })
    );
    expect(response.status).toBe(401);
    expect((await response.json()).error).toBe("UNAUTHENTICATED");
    expect(await client.actorSession.count()).toBe(before);
  });
});
