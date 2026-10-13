import { NextRequest, NextResponse } from "next/server";
import { isActorSession, requireActorSession } from "@/lib/auth/actorSession";
import { acceptParticipationInvite, previewParticipationInvite } from "@/lib/domain/participation/invite";

export async function GET(request: NextRequest) {
  const session = await requireActorSession(request);
  if (!isActorSession(session)) return session;
  const token = request.nextUrl.searchParams.get("token") ?? "";
  try {
    const value = await previewParticipationInvite({ token, actorRef: session.actorRef });
    return NextResponse.json({ ok: true, value });
  } catch (error) {
    const message = error instanceof Error ? error.message : "INVALID_INVITE";
    return NextResponse.json({ ok: false, error: message }, { status: 400 });
  }
}

export async function POST(request: NextRequest) {
  const session = await requireActorSession(request);
  if (!isActorSession(session)) return session;
  const body = await request.json().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";
  try {
    const value = await acceptParticipationInvite({ token, actorRef: session.actorRef });
    return NextResponse.json({ ok: true, value });
  } catch (error) {
    const message = error instanceof Error ? error.message : "ACCEPT_FAILED";
    const status =
      message === "OWNER_CANNOT_ACCEPT_COLLABORATOR_INVITE" || message === "FORBIDDEN"
        ? 403
        : message === "ALREADY_BOUND" ||
            message === "CONSENT_VERSION_MISMATCH" ||
            message === "LEGACY_CONSENT_UNVERIFIED"
          ? 409
          : 400;
    return NextResponse.json({ ok: false, error: message }, { status });
  }
}
