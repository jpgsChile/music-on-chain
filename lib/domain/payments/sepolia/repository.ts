import type { PrismaClient } from "@prisma/client";
import {
  assertBrowserCannotSetEconomics,
  buildPilotOrder,
  type BrowserPurchaseClaim,
  type ServerReleaseQuote,
} from "@/lib/domain/payments/pilot/order";
import {
  initialPlanes,
  transitionCheckout,
  type CheckoutEvent,
  type CheckoutGuard,
  type CheckoutState,
} from "./checkoutMachine";

type OrderDb = Pick<PrismaClient, "pilotCheckoutOrder">;

function isUnique(error: unknown): boolean {
  if (typeof error !== "object" || error === null) return false;
  const code = "code" in error ? String((error as { code: unknown }).code) : "";
  const message = error instanceof Error ? error.message : String(error);
  return code === "P2002" || message.includes("23505") || message.includes("Unique constraint");
}

export async function createPilotCheckoutOrder(
  db: OrderDb,
  input: {
    quote: ServerReleaseQuote;
    buyerActorRef: string;
    idempotencyKey: string;
    nowSeconds: bigint;
    browser?: BrowserPurchaseClaim;
  },
) {
  if (input.browser) assertBrowserCannotSetEconomics(input.browser, input.quote);
  const built = buildPilotOrder({
    quote: input.quote,
    buyerActorRef: input.buyerActorRef,
    idempotencyKey: input.idempotencyKey,
    nowSeconds: input.nowSeconds,
    browser: input.browser,
  });
  const planes = initialPlanes();
  const data = {
    id: built.orderRef,
    idempotencyKey: built.idempotencyKey,
    buyerActorRef: built.buyerActorRef,
    releaseId: built.quote.releaseId,
    chainId: built.quote.chainId,
    tokenAddress: built.quote.token,
    priceMinor: built.gross.toString(),
    treasuryActorRef: built.quote.treasuryActorRef,
    snapshotHash: built.snapshotHash,
    snapshotJson: JSON.stringify({
      releaseId: built.quote.releaseId,
      chainId: built.quote.chainId,
      priceMinor: built.gross.toString(),
      policyId: built.quote.policy.policyId,
    }),
    participantsJson: JSON.stringify(
      built.lineActors.map((row) => ({
        actorRef: row.actorRef,
        account: row.account,
        amount: row.amount.toString(),
        role: row.role,
      })),
    ),
    orderIdHash: built.orderId,
    recipientsHash: built.recipientsHash,
    policyVersion: built.quote.policy.version,
    policyIdHash: built.policyIdHash,
    expiresAt: new Date(Number(built.expiresAt) * 1000),
    checkoutStatus: "ORDER_CREATED" satisfies CheckoutState,
    ...planes,
    fundingVerified: false as const,
    accountingRecognized: false as const,
    updatedAt: new Date(Number(input.nowSeconds) * 1000),
  };
  try {
    return await db.pilotCheckoutOrder.create({ data });
  } catch (error) {
    if (!isUnique(error)) throw error;
    const existing = await db.pilotCheckoutOrder.findUnique({
      where: {
        buyerActorRef_idempotencyKey: {
          buyerActorRef: input.buyerActorRef,
          idempotencyKey: input.idempotencyKey,
        },
      },
    });
    if (!existing) throw error;
    if (existing.releaseId !== input.quote.releaseId || existing.priceMinor !== built.gross.toString()) {
      throw new Error("IDEMPOTENCY_CONFLICT");
    }
    return existing;
  }
}

export async function transitionPersistedCheckout(
  db: OrderDb,
  input: { id: string; event: CheckoutEvent; guard: CheckoutGuard },
) {
  const row = await db.pilotCheckoutOrder.findUnique({ where: { id: input.id } });
  if (!row) throw new Error("ORDER_NOT_FOUND");
  if (row.buyerActorRef !== input.guard.buyerActorRef) throw new Error("ORDER_FORBIDDEN");
  const next = transitionCheckout(row.checkoutStatus as CheckoutState, input.event, input.guard);
  const updated = await db.pilotCheckoutOrder.updateMany({
    where: { id: row.id, version: row.version },
    data: {
      checkoutStatus: next.state,
      authorizationStatus: next.planes.authorizationStatus,
      executionStatus: next.planes.executionStatus,
      finalityStatus: next.planes.finalityStatus,
      reconciliationStatus: next.planes.reconciliationStatus,
      accessStatus: next.planes.accessStatus,
      fundingVerified: false,
      accountingRecognized: false,
      version: { increment: 1 },
    },
  });
  if (updated.count !== 1) throw new Error("CONCURRENCY_CONFLICT");
  const saved = await db.pilotCheckoutOrder.findUnique({ where: { id: row.id } });
  if (!saved) throw new Error("ORDER_NOT_FOUND");
  return { row: saved, transition: next };
}

export async function createOrderOrWithhold(
  db: OrderDb,
  input: Parameters<typeof createPilotCheckoutOrder>[1],
): Promise<{ access: "WITHHELD"; orderId: string | null; error: string | null }> {
  try {
    const order = await createPilotCheckoutOrder(db, input);
    return { access: "WITHHELD", orderId: order.id, error: null };
  } catch (error) {
    const message = error instanceof Error ? error.message : "POSTGRES_FAILURE";
    if (/^[A-Z0-9_]+$/.test(message) && message !== "POSTGRES_FAILURE") {
      return { access: "WITHHELD", orderId: null, error: message };
    }
    return { access: "WITHHELD", orderId: null, error: "POSTGRES_FAILURE" };
  }
}
