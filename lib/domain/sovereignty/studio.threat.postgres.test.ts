import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { NextRequest } from "next/server";
import pg from "pg";
import { GET, POST } from "@/app/api/studio/sovereignty/route";
import { issueActorSession } from "@/lib/auth/actorSession";
import { PRIVY_ISSUER } from "@/lib/c-bind/fromPrivy";
import { createPrismaCBindStore } from "@/lib/c-bind/prismaStore";
import { provisionThenBind } from "@/lib/c-bind/session";
import { installPrismaClient } from "@/lib/db";
import { resetStudioRateLimit } from "./rateLimit";
import { setStudioExportKeyForTests } from "./studio";
import {
  acquireEphemeralPostgres,
  currentEphemeralPostgresUrl,
  ensureP3Schema,
  releaseEphemeralPostgres,
} from "./p3Postgres";

const PROOF = { sufficient: true as const };
const globalPrisma = globalThis as { prisma?: PrismaClient };
const URL = "http://localhost/api/studio/sovereignty";

async function bind(client: PrismaClient, subject: string) {
  const result = await provisionThenBind(createPrismaCBindStore(client), {
    authSubject: { issuer: PRIVY_ISSUER, subject },
    proof: PROOF,
  });
  if (!result.ok) throw new Error("BIND_FAILED");
  return result.value.actorRef;
}

function post(actorCookie: string, body: unknown, extra?: Record<string, string>) {
  return new NextRequest(URL, {
    method: "POST",
    headers: { cookie: actorCookie, "content-type": "application/json", ...extra },
    body: JSON.stringify(body),
  });
}

describe("studio sovereignty threat cases on ephemeral PostgreSQL", () => {
  let prior: PrismaClient | undefined;
  let pool: pg.Pool | undefined;
  let prisma: PrismaClient | undefined;
  let artist = "";
  let other = "";
  let artistCookie = "";
  let otherCookie = "";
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
    artist = await bind(prisma, "did:privy:threat-artist");
    other = await bind(prisma, "did:privy:threat-other");
    const artistSession = await issueActorSession({ actorRef: artist, issuer: PRIVY_ISSUER, subject: "did:privy:threat-artist" }, prisma);
    const otherSession = await issueActorSession({ actorRef: other, issuer: PRIVY_ISSUER, subject: "did:privy:threat-other" }, prisma);
    artistCookie = `moc_actor_session=${artistSession.token}`;
    otherCookie = `moc_actor_session=${otherSession.token}`;
    const declared = await POST(
      post(artistCookie, {
        action: "declare",
        objectKind: "music_release",
        objectId: `threat-${Date.now()}`,
        kind: "composition",
        statement: "THREAT-WORK",
      })
    );
    const claim = (await declared.json()).value.claim as { id: string; versionHash: string };
    claimId = claim.id;
    versionHash = claim.versionHash;
    expect((await POST(post(artistCookie, { action: "invite", claimId, parties: [other] }))).status).toBe(200);
  }, 120_000);

  afterAll(async () => {
    setStudioExportKeyForTests(null);
    installPrismaClient(prior as PrismaClient);
    await prisma?.$disconnect();
    await pool?.end();
    await releaseEphemeralPostgres();
  }, 30_000);

  it("rejects a client actor, a foreign consent, a fake party, and a roster change", async () => {
    expect((await GET(new NextRequest(URL, { headers: { "x-actor-ref": artist } }))).status).toBe(401);
    expect((await POST(post(otherCookie, { action: "consent", claimId, payloadHash: versionHash, onBehalfOf: artist }))).status).toBe(403);
    expect((await POST(post(otherCookie, { action: "invite", claimId, parties: [artist] }))).status).toBe(403);
    expect((await POST(post(artistCookie, { action: "invite", claimId, parties: ["persona@example.test"] }))).status).toBe(400);
    expect((await POST(post(artistCookie, { action: "consent", claimId, payloadHash: versionHash }))).status).toBe(403);
    const raced = await Promise.all([
      POST(post(otherCookie, { action: "consent", claimId, payloadHash: versionHash })),
      POST(post(otherCookie, { action: "consent", claimId, payloadHash: versionHash })),
    ]);
    expect(raced.every((response) => response.status === 200)).toBe(true);
    expect(await prisma!.rightsConsent.count({ where: { claimId, actorRef: other } })).toBe(1);
    expect((await POST(post(artistCookie, { action: "invite", claimId, parties: [artist] }))).status).toBe(409);
    expect((await POST(post(otherCookie, { action: "consent", claimId, payloadHash: "ab".repeat(32) }))).status).toBe(409);
  });

  it("rejects an incomplete close, a foreign export, a foreign origin, a bad cookie, and an expired session", async () => {
    const pending = await POST(
      post(artistCookie, {
        action: "declare",
        objectKind: "music_release",
        objectId: `pending-${claimId}`,
        kind: "performance",
        statement: "THREAT-PENDING",
      })
    );
    const pendingId = (await pending.json()).value.claim.id as string;
    expect((await POST(post(artistCookie, { action: "invite", claimId: pendingId, parties: [other] }))).status).toBe(200);
    const incomplete = await POST(post(artistCookie, { action: "agreement", claimIds: [pendingId] }));
    const incompleteId = (await incomplete.json()).value.id as string;
    expect((await POST(post(artistCookie, { action: "close", agreementId: incompleteId }))).status).toBe(409);

    const agreement = await POST(post(artistCookie, { action: "agreement", claimIds: [claimId] }));
    const agreementId = (await agreement.json()).value.id as string;
    expect((await POST(post(otherCookie, { action: "close", agreementId }))).status).toBe(200);
    expect((await POST(post(artistCookie, { action: "declare", actorRef: other, objectKind: "music_release", objectId: "x", kind: "composition", statement: "swap" }))).status).toBe(403);

    const secret = await POST(
      post(otherCookie, {
        action: "declare",
        objectKind: "music_release",
        objectId: `secret-${claimId}`,
        kind: "master",
        statement: "THREAT-SECRET",
      })
    );
    expect(secret.status).toBe(200);
    const exported = await POST(post(artistCookie, { action: "export" }));
    expect(JSON.stringify((await exported.json()).value.files)).not.toContain("THREAT-SECRET");

    expect((await POST(post(artistCookie, { action: "export" }, { origin: "https://evil.example" }))).status).toBe(403);
    expect((await GET(new NextRequest(URL, { headers: { cookie: `${artistCookie}tampered` } }))).status).toBe(401);

    const expired = await issueActorSession(
      { actorRef: artist, issuer: PRIVY_ISSUER, subject: "did:privy:threat-artist", ttlMs: -1_000 },
      prisma!
    );
    expect((await GET(new NextRequest(URL, { headers: { cookie: `moc_actor_session=${expired.token}` } }))).status).toBe(401);

    resetStudioRateLimit();
    let status = 0;
    for (let attempt = 0; attempt < 31; attempt += 1) {
      status = (await POST(post(otherCookie, { action: "missing" }))).status;
    }
    expect(status).toBe(429);

    const env = process.env as { NODE_ENV?: string };
    const nodeEnv = env.NODE_ENV;
    env.NODE_ENV = "production";
    expect(() => setStudioExportKeyForTests(null)).toThrow("TEST_ONLY");
    env.NODE_ENV = nodeEnv;
  });
});
