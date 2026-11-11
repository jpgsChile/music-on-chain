#!/usr/bin/env node
/**
 * G5-A recovery cleanup from /tmp/moc-g5a-runs/<runId>/manifest.json
 * Deletes only inventoried actors/profiles/sessions for that run.
 */
import fs from "node:fs";
import path from "node:path";
import {
  assertLocalIdentityDb,
  cleanupFixtures,
  loadProjectEnv,
  openPrisma,
} from "./g5a-lib.mjs";

const runId = process.argv[2];
if (!runId) {
  console.error("usage: node scripts/pilot/g5a-cleanup.mjs <runId>");
  process.exit(2);
}

const manifestPath = path.join("/tmp/moc-g5a-runs", runId, "manifest.json");
if (!fs.existsSync(manifestPath)) {
  console.error(JSON.stringify({ ok: false, error: "MANIFEST_NOT_FOUND", manifestPath }));
  process.exit(2);
}

const inventory = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const env = loadProjectEnv();
const dbUrl = (env.DATABASE_URL || "").replace(/^['"]|['"]$/g, "");
assertLocalIdentityDb(dbUrl);
const { prisma, pool } = await openPrisma(dbUrl);
try {
  const report = await cleanupFixtures(prisma, inventory);
  console.log(JSON.stringify({ ok: true, runId, report }));
} finally {
  await prisma.$disconnect();
  await pool.end();
}
