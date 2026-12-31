import { NextRequest, NextResponse } from "next/server";
import { isActorSession, requireActorSession } from "@/lib/auth/actorSession";
import {
  PublicationError,
  publishOwnedProfile,
  unpublishOwnedProfile,
} from "@/lib/artist-profile/publication";

export async function POST(request: NextRequest) {
  const session = await requireActorSession(request);
  if (!isActorSession(session)) return session;

  let action = "";
  try {
    const body = (await request.json()) as { action?: string };
    action = body.action?.trim() ?? "";
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  try {
    if (action === "publish") {
      const profile = await publishOwnedProfile(session.actorRef);
      return NextResponse.json(profile);
    }
    if (action === "unpublish") {
      const profile = await unpublishOwnedProfile(session.actorRef);
      return NextResponse.json(profile);
    }
    return NextResponse.json({ error: "Invalid action" }, { status: 400 });
  } catch (error) {
    if (error instanceof PublicationError) {
      return NextResponse.json({ error: error.message }, { status: error.status });
    }
    console.error("[POST /api/artist/profile/publication]", error);
    return NextResponse.json({ error: "Failed to update publication" }, { status: 500 });
  }
}
