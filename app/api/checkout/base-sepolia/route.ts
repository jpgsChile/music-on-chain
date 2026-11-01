import { NextResponse } from "next/server";
import { buildActivationManifest } from "@/lib/domain/payments/sepolia/activationManifest";
import { evaluateSepoliaActivation } from "@/lib/domain/payments/sepolia/activationGate";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function blocked() {
  const decision = evaluateSepoliaActivation(process.env);
  const manifest = buildActivationManifest(process.env);
  return NextResponse.json({ ...decision, manifest }, { status: 403 });
}

/** Public Base Sepolia checkout stays closed. This route does not write or broadcast. */
export function GET() {
  return blocked();
}

export function POST() {
  return blocked();
}
