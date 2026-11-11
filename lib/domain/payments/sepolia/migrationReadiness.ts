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

/** Migrations the readiness gate must see. Order in this list is not the apply order. */
export const REQUIRED_MIGRATION_DIRS = [
  "20261029190000_pilot_checkout_order",
  "20261101230000_media_asset",
  "20261105120000_g4_b1_release_draft_foundation",
  "20261105180000_g4_b5_participation_consent",
  "20261105221500_g4_b8a_successor_unique",
] as const;

const ECONOMIC_INSERT = /insert\s+into\s+"EconomicRevenue"/i;
const CHECKOUT_INSERT = /insert\s+into\s+"PilotCheckoutOrder"/i;

export function readMigrationReadiness(root = path.resolve(process.cwd(), "prisma/migrations")): {
  order: string[];
  pilotCheckoutPresent: boolean;
  /** Observational. Later additive migrations make this false. Not a checkout gate. */
  pilotCheckoutIsLast: boolean;
  requiredMigrationsPresent: boolean;
  downSqlPresent: boolean;
  migrationWritesEconomicRevenue: boolean;
  postCheckoutWritesEconomicRevenue: boolean;
  postCheckoutInsertsCheckoutOrder: boolean;
  sharedApplyPermitted: false;
} {
  const order = fs
    .readdirSync(root)
    .filter((name) => fs.existsSync(path.join(root, name, "migration.sql")))
    .sort();
  const pilot = "20261029190000_pilot_checkout_order";
  const sql = fs.readFileSync(path.join(root, pilot, "migration.sql"), "utf8");
  const postCheckout = order.filter((name) => name > pilot);
  const postSql = postCheckout
    .map((name) => fs.readFileSync(path.join(root, name, "migration.sql"), "utf8"))
    .join("\n");
  return {
    order,
    pilotCheckoutPresent: order.includes(pilot),
    pilotCheckoutIsLast: order[order.length - 1] === pilot,
    requiredMigrationsPresent: REQUIRED_MIGRATION_DIRS.every((name) => order.includes(name)),
    downSqlPresent: fs.existsSync(path.join(root, pilot, "down.sql")),
    migrationWritesEconomicRevenue: ECONOMIC_INSERT.test(sql),
    postCheckoutWritesEconomicRevenue: ECONOMIC_INSERT.test(postSql),
    postCheckoutInsertsCheckoutOrder: CHECKOUT_INSERT.test(postSql),
    sharedApplyPermitted: false,
  };
}
