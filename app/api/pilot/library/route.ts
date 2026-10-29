import { NextRequest, NextResponse } from "next/server";
import { issueCapability } from "@/lib/domain/payments/pilot/contentAccess";
import { listLocalLibrary } from "@/lib/domain/payments/pilot/library";
import { guardLocalPilotRequest } from "@/lib/domain/payments/pilot/localGuard";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const ACTOR_REF = /^moc:actor:[a-z0-9:-]{1,80}$/;

/** Test library for a local purchase. It does not read browser storage. */
export async function GET(request: NextRequest) {
  const guard = guardLocalPilotRequest({
    enabled: process.env.MOC_PILOT_LOCAL_EVM,
    host: request.headers.get("host"),
  });
  if (!guard.ok) {
    return NextResponse.json({ error: guard.reason, fundingVerified: false }, { status: guard.status });
  }
  const actorRef = request.nextUrl.searchParams.get("actorRef") ?? "";
  if (!ACTOR_REF.test(actorRef)) {
    return NextResponse.json({ error: "BUYER_ACTOR_INVALID" }, { status: 400 });
  }
  const secret = process.env.MOC_CONTENT_URL_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CONTENT_URL_SECRET_MISSING" }, { status: 503 });
  }
  const nowMs = Date.now();
  const items = listLocalLibrary(actorRef).map((entry) => ({
    orderRef: entry.orderRef,
    assetId: entry.assetId,
    transactionHash: entry.transactionHash,
    baseSepoliaVerified: false as const,
    fundingVerified: false as const,
    playback: "authorized" as const,
    token: issueCapability({
      grant: {
        grantId: entry.grantId,
        orderRef: entry.orderRef,
        actorRef: entry.actorRef,
        assetId: entry.assetId,
        status: "granted",
      },
      secret,
      nowMs,
    }),
  }));
  return NextResponse.json({
    actorRef,
    scope: "LOCAL_EVM_VERIFIED",
    baseSepoliaVerified: false,
    items,
  });
}
