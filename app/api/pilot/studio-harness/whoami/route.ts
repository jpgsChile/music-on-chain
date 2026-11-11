import { NextRequest, NextResponse } from "next/server";
import { resolveStudioSyntheticHarnessAccess } from "@/lib/pilot/studioSyntheticHarnessAccess";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = {
  "Cache-Control": "private, no-store",
  "Referrer-Policy": "no-referrer",
} as const;

/**
 * DEV-only: returns minimum identity for an already-issued synthetic Actor session.
 * Does not mint sessions. Does not accept client actorRef. Fail-closed when disabled.
 */
export async function GET(request: NextRequest) {
  const access = await resolveStudioSyntheticHarnessAccess(request);
  if (!access.ok) {
    return NextResponse.json(
      { ok: false, error: access.error },
      { status: access.status, headers: NO_STORE }
    );
  }

  return NextResponse.json(
    {
      ok: true,
      actorRef: access.session.actorRef,
      runId: access.runId,
      expiresAt: access.session.expiresAt,
    },
    { status: 200, headers: NO_STORE }
  );
}

export async function POST() {
  return NextResponse.json(
    { ok: false, error: "METHOD_NOT_ALLOWED" },
    { status: 405, headers: NO_STORE }
  );
}
