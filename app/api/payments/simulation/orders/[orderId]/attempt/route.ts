import { NextRequest } from "next/server";
import { postAttempt } from "@/lib/domain/payments/simulation/http";

export function POST(request: NextRequest, context: { params: Promise<{ orderId: string }> }) {
  return context.params.then((params) => postAttempt(request, params.orderId));
}
