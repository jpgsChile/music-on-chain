import fs from "node:fs";
import path from "node:path";

export type DatabaseTargetClass =
  | "MISSING"
  | "EPHEMERAL_LOCAL"
  | "SHARED_SUPABASE_BLOCKED"
  | "REMOTE_UNVERIFIED";

export function classifyDatabaseTarget(url: string | undefined): DatabaseTargetClass {
  const trimmed = url?.trim() ?? "";
  if (!trimmed) return "MISSING";
  if (/supabase/i.test(trimmed)) return "SHARED_SUPABASE_BLOCKED";
  if (/127\.0\.0\.1|localhost/i.test(trimmed)) return "EPHEMERAL_LOCAL";
  return "REMOTE_UNVERIFIED";
}

export function readMigrationReadiness(root = path.resolve(process.cwd(), "prisma/migrations")): {
  order: string[];
  pilotCheckoutPresent: boolean;
  pilotCheckoutIsLast: boolean;
  downSqlPresent: boolean;
  migrationWritesEconomicRevenue: boolean;
  sharedApplyPermitted: false;
} {
  const order = fs
    .readdirSync(root)
    .filter((name) => fs.existsSync(path.join(root, name, "migration.sql")))
    .sort();
  const pilot = "20261029190000_pilot_checkout_order";
  const sql = fs.readFileSync(path.join(root, pilot, "migration.sql"), "utf8");
  return {
    order,
    pilotCheckoutPresent: order.includes(pilot),
    pilotCheckoutIsLast: order[order.length - 1] === pilot,
    downSqlPresent: fs.existsSync(path.join(root, pilot, "down.sql")),
    migrationWritesEconomicRevenue: /insert\s+into\s+"EconomicRevenue"/i.test(sql),
    sharedApplyPermitted: false,
  };
}
