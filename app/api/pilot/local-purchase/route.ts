import { NextRequest, NextResponse } from "next/server";
import {
  claimedChainId,
  guardLocalPilotRequest,
  readLocalPurchaseBody,
  runGuardedLocalPurchase,
} from "@/lib/domain/payments/pilot/localHttp";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Local Ganache purchase only. Refuses every shared network, including Base Sepolia.
 * The HMAC secret is never copied into the response.
 */
export async function POST(request: NextRequest) {
  let body: unknown = null;
  try {
    body = await request.json();
  } catch {
    body = null;
  }
  const guard = guardLocalPilotRequest({
    enabled: process.env.MOC_PILOT_LOCAL_EVM,
    host: request.headers.get("host"),
    claimedChainId: claimedChainId(body),
  });
  if (!guard.ok) {
    return NextResponse.json(
      { error: guard.reason, baseSepoliaVerified: false, fundingVerified: false },
      { status: guard.status },
    );
  }
  const parsed = readLocalPurchaseBody(body);
  if (!parsed.ok) {
    return NextResponse.json(
      { error: parsed.reason, baseSepoliaVerified: false, fundingVerified: false },
      { status: parsed.status },
    );
  }
  const secret = process.env.MOC_CONTENT_URL_SECRET;
  if (!secret) {
    return NextResponse.json({ error: "CONTENT_URL_SECRET_MISSING", fundingVerified: false }, { status: 503 });
  }
  try {
    const result = await runGuardedLocalPurchase({
      buyerActorRef: parsed.buyerActorRef,
      idempotencyKey: parsed.idempotencyKey,
      releaseId: parsed.releaseId,
      secret,
      nowMs: Date.now(),
    });
    return NextResponse.json(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    const reason = /^[A-Z0-9_]+$/.test(message) ? message : "LOCAL_EXECUTION_FAILED";
    return NextResponse.json(
      { error: reason, baseSepoliaVerified: false, fundingVerified: false },
      { status: 400 },
    );
  }
}
