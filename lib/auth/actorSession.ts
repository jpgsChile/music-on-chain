import { createHash, randomBytes } from "node:crypto";
import type { Prisma, PrismaClient } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { getPrisma } from "@/lib/db";

export const ACTOR_SESSION_COOKIE = "moc_actor_session";
export const ACTOR_SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000;

/** Pilot policy: at most one non-revoked MOC session row per Actor. */
export const MOC_SESSION_POLICY = "SINGLE_ACTIVE_MOC_SESSION_PER_ACTOR" as const;

export type VerifiedActorSession = {
  actorRef: string;
  issuer: string;
  subject: string;
  expiresAt: string;
};

export type SessionRevokeResult = {
  actorResolved: boolean;
  /** True when the Actor was identified and zero active sessions remain. */
  mocSessionsRevoked: boolean;
  sessionsRevokedCount: number;
};

type Tx = Prisma.TransactionClient;

export function hashSessionToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

async function lockActorRow(tx: Tx, actorRef: string): Promise<boolean> {
  const rows = await tx.$queryRaw<Array<{ actorRef: string }>>`
    SELECT "actorRef" FROM "Actor" WHERE "actorRef" = ${actorRef} FOR UPDATE
  `;
  return rows.length > 0;
}

async function revokeActiveSessionsForActor(tx: Tx, actorRef: string): Promise<number> {
  const result = await tx.actorSession.updateMany({
    where: { actorRef, revokedAt: null },
    data: { revokedAt: new Date() },
  });
  return result.count;
}

export async function countActiveActorSessions(
  actorRef: string,
  client: PrismaClient = getPrisma(),
): Promise<number> {
  return client.actorSession.count({
    where: {
      actorRef,
      revokedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
}

/**
 * Issue a MOC session under SINGLE_ACTIVE_MOC_SESSION_PER_ACTOR.
 * Locks the Actor row, revokes prior active sessions, then inserts the new row
 * in one transaction so concurrent POSTs cannot leave two actives.
 */
export async function issueActorSession(
  input: {
    actorRef: string;
    issuer: string;
    subject: string;
    ttlMs?: number;
  },
  client: PrismaClient = getPrisma(),
): Promise<{ token: string; session: VerifiedActorSession; revokedPriorCount: number }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + (input.ttlMs ?? ACTOR_SESSION_TTL_MS));
  const tokenHash = hashSessionToken(token);

  const revokedPriorCount = await client.$transaction(async (tx) => {
    const locked = await lockActorRow(tx, input.actorRef);
    if (!locked) {
      throw new Error("SESSION_ACTOR_MISSING");
    }
    const revoked = await revokeActiveSessionsForActor(tx, input.actorRef);
    await tx.actorSession.create({
      data: {
        tokenHash,
        actorRef: input.actorRef,
        issuer: input.issuer,
        subject: input.subject,
        expiresAt,
      },
    });
    return revoked;
  });

  return {
    token,
    revokedPriorCount,
    session: {
      actorRef: input.actorRef,
      issuer: input.issuer,
      subject: input.subject,
      expiresAt: expiresAt.toISOString(),
    },
  };
}

export function readSessionToken(request: NextRequest): string | null {
  const cookie = request.cookies.get(ACTOR_SESSION_COOKIE)?.value?.trim();
  if (cookie) return cookie;
  const header = request.headers.get("authorization")?.trim() ?? "";
  if (header.toLowerCase().startsWith("bearer ")) {
    return header.slice(7).trim() || null;
  }
  return null;
}

export async function resolveVerifiedActorSession(
  request: NextRequest,
  client?: PrismaClient,
): Promise<VerifiedActorSession | { error: string; status: number }> {
  const token = readSessionToken(request);
  if (!token) {
    return { error: "UNAUTHENTICATED", status: 401 };
  }

  const db = client ?? getPrisma();
  const row = await db.actorSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
  });
  if (!row || row.revokedAt) {
    return { error: "UNAUTHENTICATED", status: 401 };
  }
  if (row.expiresAt.getTime() <= Date.now()) {
    return { error: "UNAUTHENTICATED", status: 401 };
  }

  const binding = await db.identityBinding.findUnique({
    where: {
      issuer_subject: { issuer: row.issuer, subject: row.subject },
    },
  });
  if (!binding) {
    return { error: "UNBOUND_SUBJECT", status: 401 };
  }
  if (binding.status !== "VIGENTE") {
    return { error: "BINDING_REVOKED", status: 401 };
  }
  if (binding.actorRef !== row.actorRef) {
    return { error: "SESSION_ACTOR_MISMATCH", status: 401 };
  }

  const claimed = request.headers.get("x-actor-ref")?.trim();
  if (claimed && claimed !== row.actorRef) {
    return { error: "FORBIDDEN", status: 403 };
  }

  return {
    actorRef: row.actorRef,
    issuer: row.issuer,
    subject: row.subject,
    expiresAt: row.expiresAt.toISOString(),
  };
}

export async function requireActorSession(
  request: NextRequest,
  client?: PrismaClient,
): Promise<VerifiedActorSession | NextResponse> {
  const resolved = await resolveVerifiedActorSession(request, client);
  if ("error" in resolved) {
    return NextResponse.json({ ok: false, error: resolved.error }, { status: resolved.status });
  }
  return resolved;
}

export function isActorSession(value: VerifiedActorSession | NextResponse): value is VerifiedActorSession {
  return !(value instanceof NextResponse);
}

export function actorSessionCookie(token: string, maxAgeSec = ACTOR_SESSION_TTL_MS / 1000) {
  return {
    name: ACTOR_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: maxAgeSec,
  };
}

/** Clear with the same attributes used at creation (path / sameSite / secure / httpOnly). */
export function clearActorSessionCookie() {
  return actorSessionCookie("", 0);
}

/** @deprecated Prefer revokeAllActorSessionsFromToken for logout. Kept for token-scoped helpers. */
export async function revokeActorSessionToken(
  token: string,
  client: PrismaClient = getPrisma(),
): Promise<void> {
  const trimmed = token.trim();
  if (!trimmed) return;
  await client.actorSession.updateMany({
    where: { tokenHash: hashSessionToken(trimmed), revokedAt: null },
    data: { revokedAt: new Date() },
  });
}

/**
 * Logout: resolve Actor from the MOC session cookie/token (revoked or not),
 * then revoke every active MOC session for that Actor only.
 * Does not use Privy tokens. Does not touch other Actors.
 */
export async function revokeAllActorSessionsFromToken(
  token: string | null | undefined,
  client: PrismaClient = getPrisma(),
): Promise<SessionRevokeResult> {
  const trimmed = token?.trim() ?? "";
  if (!trimmed) {
    return { actorResolved: false, mocSessionsRevoked: false, sessionsRevokedCount: 0 };
  }

  const tokenHash = hashSessionToken(trimmed);

  return client.$transaction(async (tx) => {
    const matched = await tx.actorSession.findUnique({
      where: { tokenHash },
      select: { actorRef: true },
    });
    if (!matched) {
      return { actorResolved: false, mocSessionsRevoked: false, sessionsRevokedCount: 0 };
    }

    const locked = await lockActorRow(tx, matched.actorRef);
    if (!locked) {
      // Session row without Actor is inconsistent — fail closed (no false success).
      return { actorResolved: false, mocSessionsRevoked: false, sessionsRevokedCount: 0 };
    }

    const sessionsRevokedCount = await revokeActiveSessionsForActor(tx, matched.actorRef);
    return {
      actorResolved: true,
      mocSessionsRevoked: true,
      sessionsRevokedCount,
    };
  });
}
