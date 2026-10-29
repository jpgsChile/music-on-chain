import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import {
  acquireEphemeralPostgres,
  currentEphemeralPostgresUrl,
  releaseEphemeralPostgres,
} from "@/lib/domain/sovereignty/p3Postgres";

describe("pilot migrations on ephemeral PostgreSQL", () => {
  let client: pg.Client;
  let url = "";

  beforeAll(async () => {
    await acquireEphemeralPostgres();
    url = currentEphemeralPostgresUrl();
    expect(url).not.toMatch(/supabase/i);
    expect(url).toContain("127.0.0.1");
    client = new pg.Client({ connectionString: url });
    await client.connect();
    const name = await client.query<{ name: string }>("SELECT current_database() AS name");
    expect(name.rows[0]?.name).toBe("moc_p4");
  }, 90_000);

  afterAll(async () => {
    await client?.end().catch(() => undefined);
    await releaseEphemeralPostgres();
  });

  it("applies the real migration set once, rolls back, and rejects a duplicate evidence key", async () => {
    const sql = migrationSql();
    await client.query(sql);
    const tables = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM information_schema.tables WHERE table_schema = 'public' AND table_type = 'BASE TABLE'`,
    );
    expect(Number(tables.rows[0]?.count)).toBeGreaterThan(10);
    const evidence = await client.query<{ name: string | null }>(
      `SELECT to_regclass('public."AtomicPurchaseEvidence"') AS name`,
    );
    expect(evidence.rows[0]?.name).toContain("AtomicPurchaseEvidence");

    await client.query("BEGIN");
    await expect(client.query(sql)).rejects.toThrow();
    await client.query("ROLLBACK");
    const stillThere = await client.query<{ name: string | null }>(
      `SELECT to_regclass('public."AtomicPurchaseEvidence"') AS name`,
    );
    expect(stillThere.rows[0]?.name).toContain("AtomicPurchaseEvidence");

    await client.query("BEGIN");
    await client.query(insertEvidence("row-rollback"));
    await client.query("ROLLBACK");
    const empty = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM "AtomicPurchaseEvidence"`,
    );
    expect(empty.rows[0]?.count).toBe("0");

    await client.query(insertEvidence("row-kept"));
    await expect(client.query(insertEvidence("row-duplicate"))).rejects.toThrow(/duplicate key|unique/i);
    const revenue = await client.query<{ count: string }>(
      `SELECT COUNT(*)::text AS count FROM "EconomicRevenue"`,
    );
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

function insertEvidence(id: string): string {
  return `INSERT INTO "AtomicPurchaseEvidence" (
    "id", "purchaseOrderRef", "chainId", "contractAddress", "transactionHash", "logIndex",
    "blockNumber", "blockHash", "evidenceStatus", "finalityStatus", "verificationVersion",
    "snapshotHash", "orderId", "canonicalEvidenceHash", "payer", "token", "grossAmount",
    "recipientsHash", "policyVersion", "policyIdHash", "accountingRecognitionStatus", "updatedAt"
  ) VALUES (
    '${id}', 'order-1', 84532, '0x1', '0xabc', 1,
    '1', '0xblock', 'OBSERVED', 'NONE', 'test',
    '0xs', '0xo', '0xc', '0xp', '0xt', '1',
    '0xr', 2, '0xpolicy', 'NONE', NOW()
  )`;
}
