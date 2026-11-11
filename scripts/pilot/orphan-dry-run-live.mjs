#!/usr/bin/env node
/**
 * DEV-only orphan dry-run against local Postgres. Never deletes storage.
 */
import fs from "node:fs";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

function loadEnv(p) {
  const o = {};
  if (!fs.existsSync(p)) return o;
  for (const line of fs.readFileSync(p, "utf8").split("\n")) {
    const s = line.trim();
    if (!s || s.startsWith("#") || !s.includes("=")) continue;
    const i = s.indexOf("=");
    let v = s.slice(i + 1).trim();
    while (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1).trim();
    }
    o[s.slice(0, i).trim()] = v;
  }
  return o;
}

const env = { ...loadEnv(".env"), ...loadEnv(".env.local") };
const url = (env.DATABASE_URL || process.env.DATABASE_URL || "").replace(/^['"]|['"]$/g, "");
if (!/127\.0\.0\.1|localhost/.test(url)) {
  console.error("REFUSED_NON_LOCAL_DB");
  process.exit(2);
}
const pool = new pg.Pool({ connectionString: url, max: 4 });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const mig = await prisma.$queryRawUnsafe(
  `SELECT migration_name, finished_at IS NOT NULL AS done FROM _prisma_migrations WHERE migration_name LIKE '%media_asset%'`,
);
console.log("MIGRATION=", JSON.stringify(mig));

const incomplete = await prisma.mediaAsset.findMany({
  where: {
    deletedAt: null,
    uploadStatus: { in: ["PENDING", "UPLOADED", "VERIFYING", "FAILED"] },
  },
  select: { id: true, uploadStatus: true, storageKey: true, createdAt: true },
  take: 50,
  orderBy: { createdAt: "asc" },
});
console.log("ORPHAN_DRY_RUN_ACTIVE_INCOMPLETE=", incomplete.length);
for (const row of incomplete.slice(0, 10)) {
  const key = row.storageKey;
  const redacted = key.length <= 24 ? key.slice(0, 8) + "…" : key.slice(0, 20) + "…";
  console.log("CANDIDATE=", row.uploadStatus, redacted, row.createdAt.toISOString());
}
console.log(
  "ORPHAN_POLICY=dry-run-only allowStorageDelete=false confirmDevEnvironment=false NO_DELETES",
);

const groups = await prisma.mediaAsset.groupBy({ by: ["uploadStatus"], _count: true });
console.log("STATUS_COUNTS=", JSON.stringify(groups));

await prisma.$disconnect();
await pool.end();
