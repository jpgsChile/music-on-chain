import { NextRequest } from "next/server";
import { readOrder } from "@/lib/domain/payments/simulation/http";

export function GET(request: NextRequest, context: { params: Promise<{ orderId: string }> }) {
  return context.params.then((params) => readOrder(request, params.orderId));
}
