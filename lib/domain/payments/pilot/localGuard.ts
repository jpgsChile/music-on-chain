/** Technical fixture id. It does not assert CLEAVER rights. */
export const LOCAL_REFERENCE_RELEASE_ID = "local-reference-cleaver-audio";

const ACTOR_REF = /^moc:actor:[a-z0-9:-]{1,80}$/;
const KEY = /^[a-zA-Z0-9:_-]{1,80}$/;

export function guardLocalPilotRequest(input: {
  enabled: string | undefined;
  host: string | null;
  claimedChainId?: number;
}): { ok: true } | { ok: false; status: 403 | 503; reason: string } {
  if (input.enabled !== "1") return { ok: false, status: 503, reason: "LOCAL_EVM_DISABLED" };
  if (!isLocalHost(input.host)) return { ok: false, status: 403, reason: "HOST_NOT_LOCAL" };
  if (input.claimedChainId !== undefined && input.claimedChainId !== 31337) {
    return { ok: false, status: 403, reason: "CHAIN_FORBIDDEN" };
  }
  return { ok: true };
}

export function readLocalPurchaseBody(
  body: unknown,
):
  | { ok: true; buyerActorRef: string; idempotencyKey: string; releaseId: string }
  | { ok: false; status: 400; reason: string } {
  if (!body || typeof body !== "object" || Array.isArray(body)) {
    return { ok: false, status: 400, reason: "BODY_INVALID" };
  }
  const record = body as Record<string, unknown>;
  if (
    "priceMinor" in record ||
    "recipients" in record ||
    "token" in record ||
    "treasury" in record ||
    "wallet" in record
  ) {
    return { ok: false, status: 400, reason: "BROWSER_ECONOMICS_FORBIDDEN" };
  }
  if (
    record.releaseId !== LOCAL_REFERENCE_RELEASE_ID &&
    (typeof record.releaseId !== "string" || !/^pub-[a-z0-9-]{1,64}$/.test(record.releaseId))
  ) {
    return { ok: false, status: 400, reason: "RELEASE_UNKNOWN" };
  }
  if (typeof record.buyerActorRef !== "string" || !ACTOR_REF.test(record.buyerActorRef)) {
    return { ok: false, status: 400, reason: "BUYER_ACTOR_INVALID" };
  }
  if (typeof record.idempotencyKey !== "string" || !KEY.test(record.idempotencyKey)) {
    return { ok: false, status: 400, reason: "IDEMPOTENCY_KEY_REQUIRED" };
  }
  return {
    ok: true,
    buyerActorRef: record.buyerActorRef,
    idempotencyKey: record.idempotencyKey,
    releaseId: record.releaseId,
  };
}

export function claimedChainId(body: unknown): number | undefined {
  if (!body || typeof body !== "object" || Array.isArray(body)) return undefined;
  const value = (body as Record<string, unknown>).chainId;
  if (value === undefined) return undefined;
  if (typeof value !== "number" || !Number.isInteger(value)) return Number.NaN;
  return value;
}

function isLocalHost(host: string | null): boolean {
  if (!host) return false;
  const value = host.trim().toLowerCase();
  const name = value.startsWith("[") ? value.slice(1, value.indexOf("]")) : (value.split(":")[0] ?? "");
  return name === "localhost" || name === "127.0.0.1" || name === "::1";
}
