/**
 * G5-B4A1 — synthetic Studio harness whoami security (session + activation).
 * Uses isolated PGlite for session rows; activation env points at approved DEV URL string.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { randomBytes } from "node:crypto";
import { installPrismaClient } from "@/lib/db";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { hashSessionToken, issueActorSession } from "@/lib/auth/actorSession";
import { GET as whoami } from "@/app/api/pilot/studio-harness/whoami/route";
import { resolveStudioSyntheticHarnessAccess } from "@/lib/pilot/studioSyntheticHarnessAccess";

const RUN_ID = "g5b4a1-httprun01";

const DEV_DB =
  "postgresql://moc_pilot:x@127.0.0.1:5434/moc_pilot_identity?schema=public";

const activationEnv = {
  MOC_STUDIO_SYNTHETIC_HARNESS: "1",
  NODE_ENV: "development",
  DATABASE_URL: DEV_DB,
  MOC_DEV_LOOPBACK_LISTENER: "1",
  MOC_STUDIO_SYNTHETIC_RUN_ID: RUN_ID,
};

function req(opts: {
  cookie?: string | null;
  host?: string;
  forwardedHost?: string | null;
  actorHeader?: string | null;
  url?: string;
}) {
  const headers: Record<string, string> = {
    host: opts.host ?? "127.0.0.1:3000",
  };
  if (opts.cookie) headers.cookie = `moc_actor_session=${opts.cookie}`;
  if (opts.forwardedHost) headers["x-forwarded-host"] = opts.forwardedHost;
  if (opts.actorHeader) headers["x-actor-ref"] = opts.actorHeader;
  return new NextRequest(
    opts.url ?? "http://127.0.0.1:3000/api/pilot/studio-harness/whoami",
    { headers }
  );
}

async function seedSynthetic(
  client: PrismaClient,
  actorRef: string,
  subject: string
) {
  await client.actor.create({ data: { actorRef } });
  await client.identityBinding.create({
    data: {
      issuer: "privy",
      subject,
      actorRef,
      status: "VIGENTE",
    },
  });
  return issueActorSession(
    { actorRef, issuer: "privy", subject },
    client
  );
}

describe("G5-B4A1 studio synthetic harness whoami", { timeout: 60_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;
  const actorRef = `moc:actor:g5b4a1-a-${RUN_ID}`;
  const otherRunActor = `moc:actor:g5b4a1-a-other-run-zzzz`;
  const nonsynthetic = `moc:actor:regular-user-${randomBytes(2).toString("hex")}`;

  beforeEach(async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    installPrismaClient(client);
  });

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  it("allows authorized synthetic session and returns minimum identity", async () => {
    const issued = await seedSynthetic(
      client!,
      actorRef,
      `did:privy:g5b4a1-${RUN_ID}`
    );
    const access = await resolveStudioSyntheticHarnessAccess(
      req({ cookie: issued.token }),
      activationEnv,
      client
    );
    expect(access.ok).toBe(true);
    if (!access.ok) return;
    expect(access.session.actorRef).toBe(actorRef);
    expect(access.runId).toBe(RUN_ID);

    // Route handler uses process.env — set temporarily
    const prev = { ...pickEnv() };
    setEnv(activationEnv);
    try {
      const res = await whoami(req({ cookie: issued.token }));
      expect(res.status).toBe(200);
      const json = await res.json();
      expect(json.ok).toBe(true);
      expect(json.actorRef).toBe(actorRef);
      expect(json.runId).toBe(RUN_ID);
      expect(json.token).toBeUndefined();
      expect(JSON.stringify(json)).not.toMatch(/moc_actor_session/);
    } finally {
      setEnv(prev);
    }
  });

  it("denies missing/invalid/expired/revoked sessions and identity overrides", async () => {
    setEnv(activationEnv);
    try {
      const missing = await resolveStudioSyntheticHarnessAccess(
        req({ cookie: null }),
        activationEnv,
        client
      );
      expect(missing.ok).toBe(false);
      if (!missing.ok) {
        expect(missing.status).toBe(401);
        expect(missing.error).toBe("UNAUTHENTICATED");
      }

      const invalid = await resolveStudioSyntheticHarnessAccess(
        req({ cookie: "not-a-real-token" }),
        activationEnv,
        client
      );
      expect(invalid.ok).toBe(false);

      const issued = await seedSynthetic(
        client!,
        actorRef,
        `did:privy:g5b4a1-exp-${RUN_ID}`
      );

      // Expire
      await client!.actorSession.updateMany({
        where: { tokenHash: hashSessionToken(issued.token) },
        data: { expiresAt: new Date(Date.now() - 60_000) },
      });
      const expired = await resolveStudioSyntheticHarnessAccess(
        req({ cookie: issued.token }),
        activationEnv,
        client
      );
      expect(expired.ok).toBe(false);
      if (!expired.ok) expect(expired.error).toBe("UNAUTHENTICATED");

      // Fresh then revoke
      const live = await seedSynthetic(
        client!,
        `moc:actor:g5b4a1-b-${RUN_ID}`,
        `did:privy:g5b4a1-rev-${RUN_ID}`
      );
      await client!.actorSession.updateMany({
        where: { tokenHash: hashSessionToken(live.token) },
        data: { revokedAt: new Date() },
      });
      const revoked = await resolveStudioSyntheticHarnessAccess(
        req({ cookie: live.token }),
        activationEnv,
        client
      );
      expect(revoked.ok).toBe(false);

      const forged = await resolveStudioSyntheticHarnessAccess(
        req({
          cookie: live.token,
          actorHeader: "moc:actor:forged",
          url: "http://127.0.0.1:3000/api/pilot/studio-harness/whoami",
        }),
        activationEnv,
        client
      );
      // Header override rejected before session (or FORBIDDEN from session)
      expect(forged.ok).toBe(false);
      if (!forged.ok) {
        expect(["IDENTITY_OVERRIDE_FORBIDDEN", "FORBIDDEN", "UNAUTHENTICATED"]).toContain(
          forged.error
        );
      }

      const queryForge = await resolveStudioSyntheticHarnessAccess(
        req({
          cookie: live.token,
          url: "http://127.0.0.1:3000/api/pilot/studio-harness/whoami?actorRef=x",
        }),
        activationEnv,
        client
      );
      expect(queryForge.ok).toBe(false);
      if (!queryForge.ok) expect(queryForge.error).toBe("IDENTITY_OVERRIDE_FORBIDDEN");
    } finally {
      clearActivationEnv();
    }
  });

  it("denies non-synthetic and other-run actors even with valid sessions", async () => {
    setEnv(activationEnv);
    try {
      const foreign = await seedSynthetic(
        client!,
        otherRunActor,
        `did:privy:other-${RUN_ID}`
      );
      const a = await resolveStudioSyntheticHarnessAccess(
        req({ cookie: foreign.token }),
        activationEnv,
        client
      );
      expect(a.ok).toBe(false);
      if (!a.ok) expect(a.error).toBe("SYNTHETIC_ACTOR_NOT_AUTHORIZED");

      const plain = await seedSynthetic(
        client!,
        nonsynthetic,
        `did:privy:plain-${RUN_ID}`
      );
      const b = await resolveStudioSyntheticHarnessAccess(
        req({ cookie: plain.token }),
        activationEnv,
        client
      );
      expect(b.ok).toBe(false);
      if (!b.ok) expect(b.error).toBe("SYNTHETIC_ACTOR_NOT_AUTHORIZED");
    } finally {
      clearActivationEnv();
    }
  });

  it("denies when harness disabled or production even with valid synthetic session", async () => {
    const issued = await seedSynthetic(
      client!,
      actorRef,
      `did:privy:g5b4a1-off-${RUN_ID}`
    );

    const disabled = await resolveStudioSyntheticHarnessAccess(
      req({ cookie: issued.token }),
      { ...activationEnv, MOC_STUDIO_SYNTHETIC_HARNESS: "0" },
      client
    );
    expect(disabled.ok).toBe(false);
    if (!disabled.ok) expect(disabled.error).toBe("HARNESS_DISABLED");

    const prod = await resolveStudioSyntheticHarnessAccess(
      req({ cookie: issued.token }),
      { ...activationEnv, NODE_ENV: "production" },
      client
    );
    expect(prod.ok).toBe(false);
    if (!prod.ok) {
      expect(prod.status).toBe(403);
      expect(prod.error).toBe("PRODUCTION_FORBIDDEN");
    }

    const fwd = await resolveStudioSyntheticHarnessAccess(
      req({ cookie: issued.token, forwardedHost: "evil.example" }),
      activationEnv,
      client
    );
    expect(fwd.ok).toBe(false);
    if (!fwd.ok) expect(fwd.error).toBe("FORWARDED_HOST_REJECTED");

    const fwdLocal = await resolveStudioSyntheticHarnessAccess(
      req({
        cookie: issued.token,
        host: "127.0.0.1:3000",
        forwardedHost: "localhost:3000",
      }),
      activationEnv,
      client
    );
    expect(fwdLocal.ok).toBe(true);
  });

  it("inactive binding is denied", async () => {
    setEnv(activationEnv);
    try {
      const ref = `moc:actor:g5b4a1-bind-${RUN_ID}`;
      await client!.actor.create({ data: { actorRef: ref } });
      await client!.identityBinding.create({
        data: {
          issuer: "privy",
          subject: `did:privy:bind-${RUN_ID}`,
          actorRef: ref,
          status: "REVOKED",
        },
      });
      const token = randomBytes(32).toString("base64url");
      await client!.actorSession.create({
        data: {
          tokenHash: hashSessionToken(token),
          actorRef: ref,
          issuer: "privy",
          subject: `did:privy:bind-${RUN_ID}`,
          expiresAt: new Date(Date.now() + 60_000),
        },
      });
      const access = await resolveStudioSyntheticHarnessAccess(
        req({ cookie: token }),
        activationEnv,
        client
      );
      expect(access.ok).toBe(false);
      if (!access.ok) expect(access.error).toBe("BINDING_REVOKED");
    } finally {
      clearActivationEnv();
    }
  });
});

const ENV_KEYS = [
  "MOC_STUDIO_SYNTHETIC_HARNESS",
  "NODE_ENV",
  "DATABASE_URL",
  "MOC_DEV_LOOPBACK_LISTENER",
  "MOC_STUDIO_SYNTHETIC_RUN_ID",
] as const;

function pickEnv(): Record<string, string | undefined> {
  const o: Record<string, string | undefined> = {};
  for (const k of ENV_KEYS) o[k] = process.env[k];
  return o;
}

function setEnv(values: Record<string, string | undefined>) {
  for (const k of ENV_KEYS) {
    const v = values[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
}

function clearActivationEnv() {
  for (const k of ENV_KEYS) {
    if (k === "NODE_ENV" || k === "DATABASE_URL") continue;
    delete process.env[k];
  }
}
