#!/usr/bin/env node
/**
 * G5-A1: complementary AuthZ evidence via real GET /api/releases.
 * Chrome/CDP contexts call the live Next DEV route (requireProfileAdmin).
 * Does not replace G5-A HARNESS_PASS. Never prints session tokens.
 */
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import {
  assertLocalIdentityDb,
  cleanupFixtures,
  loadProjectEnv,
  openPrisma,
  seedPair,
  withChromeContext,
  CHROME_BIN,
  COOKIE,
} from "./g5a-lib.mjs";

const APP_ORIGIN = (process.env.MOC_G5A1_ORIGIN || "http://127.0.0.1:3000").replace(/\/$/, "");

function fail(code, detail) {
  console.error(
    JSON.stringify({
      ok: false,
      marker: "MOC_PILOT_002C_D6_G5_A1_AUTHZ_BLOCKED",
      code,
      detail,
    }),
  );
  process.exit(2);
}

function readActivationConstant() {
  const src = fs.readFileSync("lib/domain/release/publishActivation.ts", "utf8");
  const m = src.match(/HTTP_PUBLISH_DEV_ACTIVATION:\s*boolean\s*=\s*(true|false)/);
  return m ? m[1] === "true" : null;
}

async function countAppTables(prisma) {
  const [releases, media, actorsG5, profilesG5] = await Promise.all([
    prisma.musicRelease.count(),
    prisma.mediaAsset.count(),
    prisma.actor.count({ where: { actorRef: { startsWith: "moc:actor:g5a-" } } }),
    prisma.artistProfile.count({ where: { id: { startsWith: "profile-g5a-" } } }),
  ]);
  return { releases, media, actorsG5, profilesG5 };
}

async function probeAppOrigin(origin) {
  const url = `${origin}/api/releases`;
  try {
    const res = await fetch(url, { method: "GET" });
    // Missing artistProfileId → 400 from the real handler (proves route is live).
    return { ok: true, status: res.status };
  } catch (e) {
    return { ok: false, error: String(e?.message || e) };
  }
}

const runId = `g5a1-${Date.now()}-${randomBytes(3).toString("hex")}`;
const runDir = path.join("/tmp/moc-g5a-runs", runId);
fs.mkdirSync(runDir, { recursive: true, mode: 0o700 });

const env = loadProjectEnv();
const dbUrl = (env.DATABASE_URL || process.env.DATABASE_URL || "").replace(/^['"]|['"]$/g, "");
if (!dbUrl) fail("MISSING_DATABASE_URL");

let dbTarget;
try {
  dbTarget = assertLocalIdentityDb(dbUrl);
} catch (e) {
  fail("DB_GUARD", String(e.message || e));
}

if (readActivationConstant() !== false) fail("HTTP_PUBLISH_NOT_FALSE");
if (!CHROME_BIN) fail("CHROME_NOT_FOUND");

const appProbe = await probeAppOrigin(APP_ORIGIN);
if (!appProbe.ok) fail("APP_ORIGIN_UNREACHABLE", { APP_ORIGIN, ...appProbe });
// Real handler returns 400 ARTIST_PROFILE_REQUIRED when query missing.
if (appProbe.status !== 400) {
  fail("APP_ROUTE_UNEXPECTED", { APP_ORIGIN, status: appProbe.status, expect: 400 });
}

const { prisma, pool } = await openPrisma(dbUrl);
let inventory = null;
let cleanupReport = null;

try {
  const before = await countAppTables(prisma);
  inventory = await seedPair(prisma, runId);

  fs.writeFileSync(
    path.join(runDir, "secrets.json"),
    JSON.stringify({ runId, tokens: { a: inventory.tokens.a, b: inventory.tokens.b } }, null, 2),
    { mode: 0o600 },
  );
  fs.writeFileSync(
    path.join(runDir, "manifest.json"),
    JSON.stringify(
      {
        runId,
        createdAt: new Date().toISOString(),
        dbTarget,
        appOrigin: APP_ORIGIN,
        route: "GET /api/releases?artistProfileId=",
        chromeBin: CHROME_BIN,
        httpPublishDevActivation: false,
        actors: inventory.actors,
        tokenFingerprints: inventory.tokenFingerprints,
        r2Used: false,
        historicalG5A: "MOC_PILOT_002C_D6_G5_A_HARNESS_PASS",
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );

  const urlFor = (profileId) =>
    `${APP_ORIGIN}/api/releases?artistProfileId=${encodeURIComponent(profileId)}`;

  const fromContext = async (label, token, profileId) => {
    return withChromeContext(label, async (ctx) => {
      if (token) await ctx.setSessionCookie(token, APP_ORIGIN);
      const cookies = await ctx.listCookieNames(urlFor(profileId));
      const res = await ctx.fetchJson(urlFor(profileId));
      return {
        cookieNames: cookies,
        hasSessionCookie: cookies.includes(COOKIE),
        status: res.status,
        error: res.json?.error ?? null,
        ok: res.json?.ok ?? null,
        valueIsArray: Array.isArray(res.json?.value),
        valueLen: Array.isArray(res.json?.value) ? res.json.value.length : null,
      };
    });
  };

  // A1-01 A → Profile A
  const a101 = await fromContext("a1-a-own", inventory.tokens.a, inventory.actors.a.profileId);
  // A1-02 B → Profile B
  const a102 = await fromContext("a1-b-own", inventory.tokens.b, inventory.actors.b.profileId);
  // A1-03 A → Profile B
  const a103 = await fromContext("a1-a-cross", inventory.tokens.a, inventory.actors.b.profileId);
  // A1-04 B → Profile A
  const a104 = await fromContext("a1-b-cross", inventory.tokens.b, inventory.actors.a.profileId);
  // A1-05 Anonymous → Profile A
  const a105 = await fromContext("a1-anon", null, inventory.actors.a.profileId);

  const results = {
    "A1-01": {
      pass: a101.status === 200 && a101.ok === true && a101.valueIsArray === true && a101.hasSessionCookie,
      expect: { status: 200, ok: true },
      got: a101,
    },
    "A1-02": {
      pass: a102.status === 200 && a102.ok === true && a102.valueIsArray === true && a102.hasSessionCookie,
      expect: { status: 200, ok: true },
      got: a102,
    },
    "A1-03": {
      pass:
        a103.status === 403 &&
        a103.error === "PROFILE_FORBIDDEN" &&
        a103.hasSessionCookie &&
        a103.valueIsArray !== true,
      expect: { status: 403, error: "PROFILE_FORBIDDEN" },
      got: a103,
    },
    "A1-04": {
      pass:
        a104.status === 403 &&
        a104.error === "PROFILE_FORBIDDEN" &&
        a104.hasSessionCookie &&
        a104.valueIsArray !== true,
      expect: { status: 403, error: "PROFILE_FORBIDDEN" },
      got: a104,
    },
    "A1-05": {
      pass:
        a105.status === 401 &&
        a105.error === "UNAUTHENTICATED" &&
        a105.hasSessionCookie === false &&
        a105.valueIsArray !== true,
      expect: { status: 401, error: "UNAUTHENTICATED" },
      got: a105,
    },
  };

  const afterRequests = await countAppTables(prisma);
  const noAppMutation =
    afterRequests.releases === before.releases && afterRequests.media === before.media;

  cleanupReport = await cleanupFixtures(prisma, inventory);
  const afterCleanup = await countAppTables(prisma);
  const cleanupVerified =
    afterCleanup.actorsG5 === 0 &&
    afterCleanup.profilesG5 === 0 &&
    !(await prisma.artistProfile.findUnique({ where: { id: inventory.actors.a.profileId } })) &&
    !(await prisma.artistProfile.findUnique({ where: { id: inventory.actors.b.profileId } }));

  const allPass = Object.values(results).every((r) => r.pass) && noAppMutation && cleanupVerified;

  const summary = {
    ok: allPass,
    marker: allPass
      ? "MOC_PILOT_002C_D6_G5_A1_AUTHZ_PASS"
      : "MOC_PILOT_002C_D6_G5_A1_AUTHZ_BLOCKED",
    authorization: "MOC_PILOT_002C_D6_G5_A1_IMPLEMENTATION_AUTHORIZED",
    preserves: "MOC_PILOT_002C_D6_G5_A_HARNESS_PASS",
    runId,
    runDir,
    dbTarget,
    appOrigin: APP_ORIGIN,
    route: "GET /api/releases?artistProfileId=",
    authPath: "cookie → requireActorSession → getProfileById → evaluateProfileAdmin (requireProfileAdmin)",
    chromeBin: CHROME_BIN,
    httpPublishDevActivation: false,
    r2Used: false,
    draftCreated: false,
    counts: { before, afterRequests, afterCleanup },
    noAppMutation,
    results,
    cleanupReport,
    cleanupVerified,
  };

  fs.writeFileSync(path.join(runDir, "results.json"), JSON.stringify(summary, null, 2), {
    mode: 0o600,
  });
  try {
    fs.rmSync(path.join(runDir, "secrets.json"), { force: true });
  } catch {
    /* ignore */
  }

  console.log(JSON.stringify(summary, null, 2));
  process.exit(allPass ? 0 : 2);
} catch (e) {
  try {
    if (inventory) cleanupReport = await cleanupFixtures(prisma, inventory);
  } catch (cleanupErr) {
    console.error(JSON.stringify({ cleanupError: String(cleanupErr) }));
  }
  fail("RUNTIME", String(e?.stack || e));
} finally {
  await prisma.$disconnect();
  await pool.end();
}
