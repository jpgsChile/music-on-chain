/**
 * G1 AuthZ: verified Actor must be the sole MVP administrator of an ArtistProfile.
 * Never trust client-supplied actorRef, wallet, artistic name, or slug as identity.
 */

import type { PrismaClient } from "@prisma/client";
import { NextRequest, NextResponse } from "next/server";
import { getProfileById } from "@/lib/artist-profile/repository";
import type { ArtistProfileRecord } from "@/lib/artist-profile/types";
import {
  isActorSession,
  requireActorSession,
  type VerifiedActorSession,
} from "@/lib/auth/actorSession";

export type ProfileAdminContext = {
  session: VerifiedActorSession;
  profile: ArtistProfileRecord;
};

export type ProfileAdminDenialCode =
  | "UNAUTHENTICATED"
  | "PROFILE_NOT_FOUND"
  | "PROFILE_UNASSIGNED"
  | "PROFILE_FORBIDDEN";

export type ProfileAdminDenial = {
  ok: false;
  error: ProfileAdminDenialCode;
  status: number;
};

export type ProfileAdminEvaluation =
  | { ok: true; profile: ArtistProfileRecord }
  | ProfileAdminDenial;

/**
 * Pure check: session actorRef vs persisted profile administrator.
 * Caller must pass the verified session actorRef — never a body/header claim alone.
 */
export function evaluateProfileAdmin(
  verifiedSessionActorRef: string,
  profile: ArtistProfileRecord | null,
): ProfileAdminEvaluation {
  const actorRef = verifiedSessionActorRef?.trim();
  if (!actorRef) {
    return { ok: false, error: "UNAUTHENTICATED", status: 401 };
  }
  if (!profile) {
    return { ok: false, error: "PROFILE_NOT_FOUND", status: 404 };
  }
  if (!profile.actorRef) {
    return { ok: false, error: "PROFILE_UNASSIGNED", status: 403 };
  }
  if (profile.actorRef !== actorRef) {
    return { ok: false, error: "PROFILE_FORBIDDEN", status: 403 };
  }
  return { ok: true, profile };
}

export function isProfileAdminContext(
  value: ProfileAdminContext | NextResponse,
): value is ProfileAdminContext {
  return !(value instanceof NextResponse) && "session" in value && "profile" in value;
}

/**
 * HTTP helper for future media/release routes.
 * Resolves ArtistProfile by id from persistence; authorizes via verified Actor session only.
 */
export async function requireProfileAdmin(
  request: NextRequest,
  artistProfileId: string,
  client?: PrismaClient,
): Promise<ProfileAdminContext | NextResponse> {
  const session = await requireActorSession(request, client);
  if (!isActorSession(session)) {
    return session;
  }

  const profile = await getProfileById(artistProfileId);
  const decision = evaluateProfileAdmin(session.actorRef, profile);
  if (!decision.ok) {
    return NextResponse.json(
      { ok: false, error: decision.error },
      { status: decision.status },
    );
  }

  return { session, profile: decision.profile };
}
