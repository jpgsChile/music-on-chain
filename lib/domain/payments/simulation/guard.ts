export type SimulationEnv = Record<string, string | undefined>;

/** libpq marker required on the live simulation connection. */
export const SIMULATION_APPLICATION_NAME = "moc_pay_simulation";

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "localhost", "::1"]);
const MAX_TOKEN_LENGTH = 200;

/**
 * Fail closed. Both flags are required. Production and Vercel production
 * cannot enter. Any settlement adapter other than unset or mock is rejected,
 * including Base and unknown values.
 */
export function assertSimulationPermitted(env: SimulationEnv): void {
  if (env.NODE_ENV === "production" || env.VERCEL_ENV === "production") {
    throw new Error("SIMULATION_FORBIDDEN");
  }
  const adapter = (env.MOC_SETTLEMENT_ADAPTER ?? "").trim().toLowerCase();
  if (adapter && adapter !== "mock") {
    throw new Error("SIMULATION_FORBIDDEN");
  }
  if (env.MOC_PAY_SIMULATION !== "1" || env.MOC_PAY_SIMULATION_EPHEMERAL !== "1") {
    throw new Error("SIMULATION_DISABLED");
  }
}

/**
 * Ephemeral databases created by the local helper are `moc_p` plus digits
 * (`moc_p3`, `moc_p4`). A prefix of `moc_p` alone also matches names such as
 * `moc_payments` and `moc_production`, so the digits-only form is required.
 */
export function assertEphemeralDatabaseName(name: string): void {
  if (!/^moc_p[0-9]+$/.test(name)) {
    throw new Error("SIMULATION_DATABASE_FORBIDDEN");
  }
}

export function readPgTarget(raw: string): { host: string; database: string } | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== "postgresql:" && url.protocol !== "postgres:") return null;
    const database = decodeURIComponent(url.pathname.replace(/^\//, ""));
    if (!url.hostname || !database) return null;
    return { host: url.hostname, database };
  } catch {
    return null;
  }
}

/**
 * The declared simulation URL must be loopback and must name the same database
 * as MOC_PAY_SIMULATION_DB_NAME. A remote DATABASE_URL in the same process is
 * ambiguous and is refused, even when the simulation flags are set.
 */
export function assertSimulationTarget(env: SimulationEnv): void {
  const expected = env.MOC_PAY_SIMULATION_DB_NAME?.trim() ?? "";
  assertEphemeralDatabaseName(expected);
  const dedicated = env.MOC_PAY_SIMULATION_DATABASE_URL?.trim() ?? "";
  const target = dedicated ? readPgTarget(dedicated) : null;
  if (!target || !LOOPBACK_HOSTS.has(target.host) || target.database !== expected) {
    throw new Error("SIMULATION_DATABASE_FORBIDDEN");
  }
  const shared = env.DATABASE_URL?.trim();
  if (!shared) return;
  const other = readPgTarget(shared);
  if (!other || !LOOPBACK_HOSTS.has(other.host) || other.database !== expected) {
    throw new Error("SIMULATION_DATABASE_FORBIDDEN");
  }
}

export function simulationDatabaseUrl(baseUrl: string): string {
  const url = new URL(baseUrl);
  url.searchParams.set("application_name", SIMULATION_APPLICATION_NAME);
  return url.toString();
}

const FORBIDDEN_ORDER_FIELDS = new Set([
  "price",
  "currency",
  "asset",
  "assetId",
  "fee",
  "protocolFeeBps",
  "convenienceFeeBps",
  "participants",
  "shares",
  "wallet",
  "payee",
  "walletAddress",
  "funding",
  "fundingStatus",
  "status",
  "paymentStatus",
  "verified",
  "decimals",
  "chainId",
  "grossUnits",
  "gross",
  "tokenContract",
  "atomicUnits",
  "internalServerAtomicUnits",
]);

export function assertOrderBody(body: Record<string, unknown>): { releaseId: string; idempotencyKey: string } {
  for (const key of Object.keys(body)) {
    if (FORBIDDEN_ORDER_FIELDS.has(key) || (key !== "releaseId" && key !== "idempotencyKey")) {
      throw new Error("CLIENT_FIELD_FORBIDDEN");
    }
  }
  if (typeof body.releaseId !== "string" || !body.releaseId.trim() || body.releaseId.trim().length > MAX_TOKEN_LENGTH) {
    throw new Error("RELEASE_REQUIRED");
  }
  if (
    typeof body.idempotencyKey !== "string" ||
    !body.idempotencyKey.trim() ||
    body.idempotencyKey.trim().length > MAX_TOKEN_LENGTH
  ) {
    throw new Error("IDEMPOTENCY_KEY_REQUIRED");
  }
  return { releaseId: body.releaseId.trim(), idempotencyKey: body.idempotencyKey.trim() };
}

export function assertEvidenceKey(value: string): string {
  const key = value.trim();
  if (!key || key.length > MAX_TOKEN_LENGTH) throw new Error("EVIDENCE_KEY_REQUIRED");
  return key;
}

export function parseAtomicUnits(value: unknown): bigint {
  if (typeof value !== "string" || !/^[0-9]+$/.test(value)) {
    throw new Error("ATOMIC_UNITS_REQUIRED");
  }
  return BigInt(value);
}

/** The simulation vertical has no path into real settlement. */
export function refuseRealSettlement(): never {
  throw new Error("SIMULATED_SETTLEMENT_FORBIDDEN");
}
