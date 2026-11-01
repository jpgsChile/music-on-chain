import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import {
  acquireEphemeralPostgres,
  currentEphemeralPostgresUrl,
  openP3Client,
  releaseEphemeralPostgres,
} from "@/lib/domain/sovereignty/p3Postgres";
import { privateKeyToAccount } from "viem/accounts";
import { LOCAL_BENEFICIARY_B_KEY, LOCAL_BENEFICIARY_KEY } from "@/lib/domain/economics/execution/base/localChain";
import { MOC_PRODUCT_FEE_POLICY_V2 } from "@/lib/domain/economics/policy";
import type { ServerReleaseQuote } from "@/lib/domain/payments/pilot/order";
import { createPilotCheckoutOrder, transitionPersistedCheckout } from "@/lib/domain/payments/sepolia/repository";
import type { CheckoutGuard } from "@/lib/domain/payments/sepolia/checkoutMachine";
import { BASE_SEPOLIA_USDC_OBSERVATION } from "@/lib/domain/payments/sepolia/usdcObservation";

describe("pilot checkout order on ephemeral PostgreSQL", () => {
  let client: pg.Client;
  let prisma: ReturnType<typeof openP3Client>["prisma"];
  let pool: ReturnType<typeof openP3Client>["pool"];

  beforeAll(async () => {
    await acquireEphemeralPostgres();
    const url = currentEphemeralPostgresUrl();
    expect(url).not.toMatch(/supabase/i);
    expect(url).toContain("127.0.0.1");
    client = new pg.Client({ connectionString: url });
    await client.connect();
    await client.query(migrationSql());
  }, 90_000);

  afterAll(async () => {
    await prisma?.$disconnect().catch(() => undefined);
    await pool?.end().catch(() => undefined);
    await client?.end().catch(() => undefined);
    await releaseEphemeralPostgres();
  });

  it("rolls the new table back and rejects funding verification", async () => {
    const down = fs.readFileSync(
      path.resolve(process.cwd(), "prisma/migrations/20261029190000_pilot_checkout_order/down.sql"),
      "utf8",
    );
    await client.query(down);
    const gone = await client.query<{ name: string | null }>(`SELECT to_regclass('public."PilotCheckoutOrder"') AS name`);
    expect(gone.rows[0]?.name).toBeNull();
    await client.query(
      fs.readFileSync(
        path.resolve(process.cwd(), "prisma/migrations/20261029190000_pilot_checkout_order/migration.sql"),
        "utf8",
      ),
    );
    await expect(
      client.query(
        `INSERT INTO "PilotCheckoutOrder" (
          "id", "idempotencyKey", "buyerActorRef", "releaseId", "chainId", "tokenAddress", "priceMinor",
          "treasuryActorRef", "snapshotHash", "snapshotJson", "participantsJson", "orderIdHash", "recipientsHash",
          "policyVersion", "policyIdHash", "expiresAt", "checkoutStatus", "authorizationStatus", "executionStatus",
          "finalityStatus", "reconciliationStatus", "accessStatus", "fundingVerified", "updatedAt"
        ) VALUES (
          'bad', 'k', 'moc:actor:fan', 'pub-a', 84532, '0x1', '1',
          'moc:actor:treasury', '0xs', '{}', '[]', '0xo', '0xr',
          2, '0xp', NOW(), 'ORDER_CREATED', 'NONE', 'NONE',
          'NONE', 'NONE', 'WITHHELD', true, NOW()
        )`,
      ),
    ).rejects.toThrow(/funding|check/i);
  });

  it("stores one server order per idempotency key and serializes transitions", async () => {
    const opened = openP3Client();
    prisma = opened.prisma;
    pool = opened.pool;
    const artist = privateKeyToAccount(LOCAL_BENEFICIARY_KEY).address;
    const treasury = privateKeyToAccount(LOCAL_BENEFICIARY_B_KEY).address;
    const serverQuote: ServerReleaseQuote = {
      releaseId: "pub-synthetic-norte",
      workId: "work-norte",
      bandId: "synthetic-norte",
      title: "Pieza sintética",
      artistActorRef: "moc:actor:synthetic-norte",
      priceMinor: 5_000_000n,
      decimals: 6,
      chainId: 84532,
      token: BASE_SEPOLIA_USDC_OBSERVATION.proxy,
      policy: MOC_PRODUCT_FEE_POLICY_V2,
      policyScope: "current-sales",
      participants: [
        { actorRef: "moc:actor:synthetic-norte", wallet: artist, poolBps: 10_000, consent: "granted" },
      ],
      treasuryActorRef: "moc:actor:treasury-synthetic",
      treasuryWallet: treasury,
      protectedAssetId: "synthetic-norte-track",
    };
    const buyer = "moc:actor:fan-synthetic";
    const first = await createPilotCheckoutOrder(prisma, {
      quote: serverQuote,
      buyerActorRef: buyer,
      idempotencyKey: "same-key",
      nowSeconds: 1_700_000_000n,
    });
    const second = await createPilotCheckoutOrder(prisma, {
      quote: serverQuote,
      buyerActorRef: buyer,
      idempotencyKey: "same-key",
      nowSeconds: 1_700_000_000n,
    });
    expect(second.id).toBe(first.id);
    expect(first.fundingVerified).toBe(false);
    expect(first.priceMinor).toBe("5000000");
    await expect(
      createPilotCheckoutOrder(prisma, {
        quote: { ...serverQuote, releaseId: "pub-other" },
        buyerActorRef: buyer,
        idempotencyKey: "same-key",
        nowSeconds: 1_700_000_000n,
      }),
    ).rejects.toThrow(/IDEMPOTENCY_CONFLICT/);

    const blockGuard: CheckoutGuard = {
      mode: "PUBLIC_CHECKOUT",
      nowSeconds: 1_700_000_000n,
      expiresAt: 1_700_000_900n,
      requesterActorRef: buyer,
      buyerActorRef: buyer,
      sessionActive: true,
      snapshotMatches: true,
      quorumAgrees: false,
      browserMark: false,
      fundingVerifiedRequested: false,
      accountingRequested: false,
      liveSubmissionPermitted: false,
    };
    const raced = await Promise.allSettled([
      transitionPersistedCheckout(prisma, { id: first.id, event: "BLOCK", guard: blockGuard }),
      transitionPersistedCheckout(prisma, { id: first.id, event: "BLOCK", guard: blockGuard }),
    ]);
    const fulfilled = raced.filter((row) => row.status === "fulfilled");
    const rejected = raced.filter((row) => row.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(Error);
    expect(String((rejected[0] as PromiseRejectedResult).reason)).toMatch(/CONCURRENCY_CONFLICT/);
    const revenue = await client.query<{ count: string }>(`SELECT COUNT(*)::text AS count FROM "EconomicRevenue"`);
    expect(revenue.rows[0]?.count).toBe("0");
  });
});

function migrationSql(): string {
  const root = path.resolve(process.cwd(), "prisma/migrations");
  return fs
    .readdirSync(root)
    .filter((name) => fs.existsSync(path.join(root, name, "migration.sql")))
    .sort()
    .map((name) => fs.readFileSync(path.join(root, name, "migration.sql"), "utf8"))
    .join("\n");
}
