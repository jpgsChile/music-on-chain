import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { NextRequest } from "next/server";
import pg from "pg";
import {
  DELETE as deleteSession,
  POST as postSession,
} from "@/app/api/identity/session/route";
import {
  MOC_SESSION_POLICY,
  countActiveActorSessions,
  hashSessionToken,
  issueActorSession,
  resolveVerifiedActorSession,
  revokeAllActorSessionsFromToken,
} from "@/lib/auth/actorSession";
import { createMockPrivyVerifier } from "@/lib/auth/mockPrivyVerifier";
import { setPrivyVerifierForTests } from "@/lib/auth/privyVerifierRuntime";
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

const PROOF = { sufficient: true as const };
const globalPrisma = globalThis as { prisma?: PrismaClient };

async function bind(client: PrismaClient, subject: string) {
  const result = await provisionThenBind(createPrismaCBindStore(client), {
    authSubject: { issuer: PRIVY_ISSUER, subject },
    proof: PROOF,
  });
  if (!result.ok) throw new Error(result.error);
  return result.value.actorRef;
}

function authPost(bearer: string) {
  return new NextRequest("http://localhost/api/identity/session", {
    method: "POST",
    headers: {
      authorization: `Bearer ${bearer}`,
      "content-type": "application/json",
    },
    body: JSON.stringify({}),
  });
}

describe(`SINGLE_ACTIVE policy (${MOC_SESSION_POLICY}) on ephemeral PostgreSQL`, () => {
  let prior: PrismaClient | undefined;
  let pool: pg.Pool | undefined;
  let prisma: PrismaClient | undefined;

  beforeAll(async () => {
    prior = globalPrisma.prisma;
    await acquireEphemeralPostgres();
    await ensureP3Schema();
    pool = new pg.Pool({ connectionString: currentEphemeralPostgresUrl(), max: 8 });
    prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
    installPrismaClient(prisma);
  }, 120_000);

  afterAll(async () => {
    setPrivyVerifierForTests(null);
    await prisma?.$disconnect().catch(() => undefined);
    await pool?.end().catch(() => undefined);
    if (prior) installPrismaClient(prior);
    else delete globalPrisma.prisma;
    await releaseEphemeralPostgres();
  }, 60_000);

  it("1) first login issues exactly one active session", async () => {
    const actorRef = await bind(prisma!, "did:privy:sa-first");
    const issued = await issueActorSession(
      { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-first" },
      prisma!,
    );
    expect(await countActiveActorSessions(actorRef, prisma!)).toBe(1);
    const resolved = await resolveVerifiedActorSession(
      new NextRequest("http://localhost", {
        headers: { authorization: `Bearer ${issued.token}` },
      }),
      prisma!,
    );
    expect("actorRef" in resolved && resolved.actorRef).toBe(actorRef);
  });

  it("2) second login of the same Actor leaves a single active session", async () => {
    const actorRef = await bind(prisma!, "did:privy:sa-second");
    const first = await issueActorSession(
      { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-second" },
      prisma!,
    );
    const second = await issueActorSession(
      { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-second" },
      prisma!,
    );
    expect(second.revokedPriorCount).toBeGreaterThanOrEqual(1);
    expect(await countActiveActorSessions(actorRef, prisma!)).toBe(1);
    const old = await resolveVerifiedActorSession(
      new NextRequest("http://localhost", {
        headers: { authorization: `Bearer ${first.token}` },
      }),
      prisma!,
    );
    expect("error" in old && old.error).toBe("UNAUTHENTICATED");
    const neu = await resolveVerifiedActorSession(
      new NextRequest("http://localhost", {
        headers: { authorization: `Bearer ${second.token}` },
      }),
      prisma!,
    );
    expect("actorRef" in neu && neu.actorRef).toBe(actorRef);
  });

  it("3) two concurrent session issues for the same Actor leave one active", async () => {
    const actorRef = await bind(prisma!, "did:privy:sa-race");
    const [a, b] = await Promise.all([
      issueActorSession(
        { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-race" },
        prisma!,
      ),
      issueActorSession(
        { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-race" },
        prisma!,
      ),
    ]);
    expect(await countActiveActorSessions(actorRef, prisma!)).toBe(1);
    const alive = await Promise.all(
      [a.token, b.token].map((token) =>
        resolveVerifiedActorSession(
          new NextRequest("http://localhost", {
            headers: { authorization: `Bearer ${token}` },
          }),
          prisma!,
        ),
      ),
    );
    expect(alive.filter((row) => "actorRef" in row)).toHaveLength(1);

    // HTTP path after bind exists (Strict Mode remount): both succeed, one active.
    setPrivyVerifierForTests(
      createMockPrivyVerifier({ subjects: { "sa-race-http": "did:privy:sa-race" } }),
    );
    const [h1, h2] = await Promise.all([
      postSession(authPost("sa-race-http")),
      postSession(authPost("sa-race-http")),
    ]);
    expect(h1.status).toBe(200);
    expect(h2.status).toBe(200);
    expect(await countActiveActorSessions(actorRef, prisma!)).toBe(1);
  });

  it("4+5) rotation revokes prior token; revoked token cannot authorize", async () => {
    const actorRef = await bind(prisma!, "did:privy:sa-rotate");
    const prior = await issueActorSession(
      { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-rotate" },
      prisma!,
    );
    await issueActorSession(
      { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-rotate" },
      prisma!,
    );
    const row = await prisma!.actorSession.findUnique({
      where: { tokenHash: hashSessionToken(prior.token) },
    });
    expect(row?.revokedAt).not.toBeNull();
    const resolved = await resolveVerifiedActorSession(
      new NextRequest("http://localhost", {
        headers: { cookie: `moc_actor_session=${prior.token}` },
      }),
      prisma!,
    );
    expect("error" in resolved).toBe(true);
  });

  it("6) logout with multiple prior actives clears all for that Actor", async () => {
    const actorRef = await bind(prisma!, "did:privy:sa-multi");
    // Bypass policy insert to simulate pre-hardening orphans, then logout via cookie.
    await prisma!.actorSession.createMany({
      data: [
        {
          tokenHash: hashSessionToken("orphan-a-" + actorRef),
          actorRef,
          issuer: PRIVY_ISSUER,
          subject: "did:privy:sa-multi",
          expiresAt: new Date(Date.now() + 86_400_000),
        },
        {
          tokenHash: hashSessionToken("orphan-b-" + actorRef),
          actorRef,
          issuer: PRIVY_ISSUER,
          subject: "did:privy:sa-multi",
          expiresAt: new Date(Date.now() + 86_400_000),
        },
      ],
    });
    const live = await issueActorSession(
      { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-multi" },
      prisma!,
    );
    // issue already revoked orphans; create two more orphans after issue to stress logout
    await prisma!.actorSession.create({
      data: {
        tokenHash: hashSessionToken("orphan-c-" + actorRef),
        actorRef,
        issuer: PRIVY_ISSUER,
        subject: "did:privy:sa-multi",
        expiresAt: new Date(Date.now() + 86_400_000),
      },
    });
    expect(await countActiveActorSessions(actorRef, prisma!)).toBeGreaterThanOrEqual(2);

    const res = await deleteSession(
      new NextRequest("http://localhost/api/identity/session", {
        method: "DELETE",
        headers: { cookie: `moc_actor_session=${live.token}` },
      }),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.mocSessionsRevoked).toBe(true);
    expect(await countActiveActorSessions(actorRef, prisma!)).toBe(0);
  });

  it("7) repeated logout is idempotent and does not claim false success without cookie", async () => {
    const actorRef = await bind(prisma!, "did:privy:sa-repeat");
    const issued = await issueActorSession(
      { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-repeat" },
      prisma!,
    );
    const first = await deleteSession(
      new NextRequest("http://localhost/api/identity/session", {
        method: "DELETE",
        headers: { cookie: `moc_actor_session=${issued.token}` },
      }),
    );
    expect((await first.json()).mocSessionsRevoked).toBe(true);
    const second = await deleteSession(
      new NextRequest("http://localhost/api/identity/session", {
        method: "DELETE",
        headers: { cookie: `moc_actor_session=${issued.token}` },
      }),
    );
    const secondBody = await second.json();
    // Cookie token still resolves the Actor row (revoked); ensures zero actives again.
    expect(secondBody.actorResolved).toBe(true);
    expect(secondBody.mocSessionsRevoked).toBe(true);
    expect(await countActiveActorSessions(actorRef, prisma!)).toBe(0);

    const bare = await deleteSession(
      new NextRequest("http://localhost/api/identity/session", { method: "DELETE" }),
    );
    const bareBody = await bare.json();
    expect(bareBody.ok).toBe(true);
    expect(bareBody.mocSessionsRevoked).toBe(false);
  });

  it("8) logout of Actor A does not revoke Actor B", async () => {
    const a = await bind(prisma!, "did:privy:sa-iso-a");
    const b = await bind(prisma!, "did:privy:sa-iso-b");
    const sessionA = await issueActorSession(
      { actorRef: a, issuer: PRIVY_ISSUER, subject: "did:privy:sa-iso-a" },
      prisma!,
    );
    const sessionB = await issueActorSession(
      { actorRef: b, issuer: PRIVY_ISSUER, subject: "did:privy:sa-iso-b" },
      prisma!,
    );
    await revokeAllActorSessionsFromToken(sessionA.token, prisma!);
    expect(await countActiveActorSessions(a, prisma!)).toBe(0);
    expect(await countActiveActorSessions(b, prisma!)).toBe(1);
    const stillB = await resolveVerifiedActorSession(
      new NextRequest("http://localhost", {
        headers: { authorization: `Bearer ${sessionB.token}` },
      }),
      prisma!,
    );
    expect("actorRef" in stillB && stillB.actorRef).toBe(b);
  });

  it("9) transactional failure: missing Actor does not emit a session", async () => {
    await expect(
      issueActorSession(
        {
          actorRef: "moc:actor:does-not-exist",
          issuer: PRIVY_ISSUER,
          subject: "did:privy:missing",
        },
        prisma!,
      ),
    ).rejects.toThrow(/SESSION_ACTOR_MISSING/);
    expect(
      await prisma!.actorSession.count({
        where: { actorRef: "moc:actor:does-not-exist" },
      }),
    ).toBe(0);
  });

  it("10) absent / invalid / revoked cookie cannot authorize", async () => {
    const absent = await resolveVerifiedActorSession(new NextRequest("http://localhost"), prisma!);
    expect("error" in absent && absent.error).toBe("UNAUTHENTICATED");

    const invalid = await resolveVerifiedActorSession(
      new NextRequest("http://localhost", {
        headers: { cookie: "moc_actor_session=not-a-real-session" },
      }),
      prisma!,
    );
    expect("error" in invalid && invalid.error).toBe("UNAUTHENTICATED");

    const actorRef = await bind(prisma!, "did:privy:sa-cookie");
    const issued = await issueActorSession(
      { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-cookie" },
      prisma!,
    );
    await revokeAllActorSessionsFromToken(issued.token, prisma!);
    const revoked = await resolveVerifiedActorSession(
      new NextRequest("http://localhost", {
        headers: { cookie: `moc_actor_session=${issued.token}` },
      }),
      prisma!,
    );
    expect("error" in revoked && revoked.error).toBe("UNAUTHENTICATED");
  });

  it("11+12) re-entry path and Strict Mode double-issue keep a single active", async () => {
    const actorRef = await bind(prisma!, "did:privy:sa-reentry");
    const login1 = await issueActorSession(
      { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-reentry" },
      prisma!,
    );
    await revokeAllActorSessionsFromToken(login1.token, prisma!);
    expect(await countActiveActorSessions(actorRef, prisma!)).toBe(0);

    const [x, y] = await Promise.all([
      issueActorSession(
        { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-reentry" },
        prisma!,
      ),
      issueActorSession(
        { actorRef, issuer: PRIVY_ISSUER, subject: "did:privy:sa-reentry" },
        prisma!,
      ),
    ]);
    expect(await countActiveActorSessions(actorRef, prisma!)).toBe(1);
    const aliveX = await resolveVerifiedActorSession(
      new NextRequest("http://localhost", {
        headers: { authorization: `Bearer ${x.token}` },
      }),
      prisma!,
    );
    const aliveY = await resolveVerifiedActorSession(
      new NextRequest("http://localhost", {
        headers: { authorization: `Bearer ${y.token}` },
      }),
      prisma!,
    );
    const okCount = [aliveX, aliveY].filter((r) => "actorRef" in r).length;
    expect(okCount).toBe(1);
  });
});
