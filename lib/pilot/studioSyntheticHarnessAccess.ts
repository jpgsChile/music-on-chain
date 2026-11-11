/**
 * Compose activation guard + verified Actor session for the synthetic Studio harness.
 * Identity is derived only from the server-validated session cookie/token.
 */

import type { NextRequest } from "next/server";
import type { PrismaClient } from "@prisma/client";
import {
  resolveVerifiedActorSession,
  type VerifiedActorSession,
} from "@/lib/auth/actorSession";
import {
  guardStudioSyntheticHarness,
  hasForbiddenIdentityOverrides,
  isAuthorizedSyntheticHarnessActor,
  type StudioSyntheticGuardDenial,
} from "./studioSyntheticHarnessGuard";

export type StudioSyntheticAccessAllow = {
  ok: true;
  runId: string;
  session: VerifiedActorSession;
};

export type StudioSyntheticAccessDenial = {
  ok: false;
  status: number;
  error: string;
};

/** Optional overrides for tests; unspecified keys fall back to process.env. */
export type StudioSyntheticEnv = {
  MOC_STUDIO_SYNTHETIC_HARNESS?: string;
  NODE_ENV?: string;
  DATABASE_URL?: string;
  MOC_DEV_LOOPBACK_LISTENER?: string;
  MOC_STUDIO_SYNTHETIC_RUN_ID?: string;
};

export async function resolveStudioSyntheticHarnessAccess(
  request: NextRequest,
  envOverrides: StudioSyntheticEnv = {},
  client?: PrismaClient
): Promise<StudioSyntheticAccessAllow | StudioSyntheticAccessDenial> {
  if (
    hasForbiddenIdentityOverrides({
      url: request.url,
      headerActorRef: request.headers.get("x-actor-ref"),
    })
  ) {
    return { ok: false, status: 403, error: "IDENTITY_OVERRIDE_FORBIDDEN" };
  }

  const env = { ...process.env, ...envOverrides };

  const activation = guardStudioSyntheticHarness({
    enabled: env.MOC_STUDIO_SYNTHETIC_HARNESS,
    nodeEnv: env.NODE_ENV,
    host: request.headers.get("host"),
    forwardedHost: request.headers.get("x-forwarded-host"),
    databaseUrl: env.DATABASE_URL,
    loopbackListener: env.MOC_DEV_LOOPBACK_LISTENER,
    runId: env.MOC_STUDIO_SYNTHETIC_RUN_ID,
  });
  if (!activation.ok) {
    return denialFromGuard(activation);
  }

  const session = await resolveVerifiedActorSession(request, client);
  if ("error" in session) {
    return { ok: false, status: session.status, error: session.error };
  }

  if (!isAuthorizedSyntheticHarnessActor(session.actorRef, activation.runId)) {
    return { ok: false, status: 403, error: "SYNTHETIC_ACTOR_NOT_AUTHORIZED" };
  }

  return { ok: true, runId: activation.runId, session };
}

function denialFromGuard(
  denial: StudioSyntheticGuardDenial
): StudioSyntheticAccessDenial {
  return { ok: false, status: denial.status, error: denial.reason };
}
