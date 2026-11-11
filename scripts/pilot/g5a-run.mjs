#!/usr/bin/env node
/**
 * G5-A authorized run: harness + identity isolation (G5-01…04 + symmetric).
 * Writes run artifacts under /tmp/moc-g5a-runs/<runId>/ (tokens never printed).
 */
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import {
  assertLocalIdentityDb,
  cleanupFixtures,
  evaluateProfileAdmin,
  loadProjectEnv,
  openPrisma,
  resolveSessionActor,
  seedPair,
  startEchoServer,
  withChromeContext,
  CHROME_BIN,
  COOKIE,
} from "./g5a-lib.mjs";

function readActivationConstant() {
  const src = fs.readFileSync("lib/domain/release/publishActivation.ts", "utf8");
  const m = src.match(/HTTP_PUBLISH_DEV_ACTIVATION:\s*boolean\s*=\s*(true|false)/);
  return m ? m[1] === "true" : null;
}

function fail(code, detail) {
  console.error(JSON.stringify({ ok: false, marker: "MOC_PILOT_002C_D6_G5_A_HARNESS_BLOCKED", code, detail }));
  process.exit(2);
}

const runId = `g5a-${Date.now()}-${randomBytes(3).toString("hex")}`;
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

const httpPublishOn = readActivationConstant();
if (httpPublishOn !== false) {
  fail("HTTP_PUBLISH_NOT_FALSE", { httpPublishOn });
}
if (!CHROME_BIN) fail("CHROME_NOT_FOUND");

const results = {};
const { prisma, pool } = await openPrisma(dbUrl);
let inventory = null;
let echo = null;
let cleanupReport = null;

try {
  const probe = await pool.query(
    "select current_database() as db, inet_server_port() as port",
  );
  if (probe.rows[0].db !== "moc_pilot_identity") {
    fail("DB_PROBE_MISMATCH", probe.rows[0]);
  }

  inventory = await seedPair(prisma, runId);
  // Persist tokens only under /tmp (mode 600). Evidence cites fingerprints only.
  fs.writeFileSync(
    path.join(runDir, "secrets.json"),
    JSON.stringify(
      {
        runId,
        tokens: {
          a: inventory.tokens.a,
          b: inventory.tokens.b,
        },
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );
  const publicInventory = {
    runId,
    createdAt: new Date().toISOString(),
    dbTarget,
    chromeBin: CHROME_BIN,
    httpPublishDevActivation: false,
    actors: inventory.actors,
    tokenFingerprints: inventory.tokenFingerprints,
    r2Used: false,
  };
  fs.writeFileSync(
    path.join(runDir, "manifest.json"),
    JSON.stringify(publicInventory, null, 2),
    { mode: 0o600 },
  );

  const profileA = await prisma.artistProfile.findUnique({
    where: { id: inventory.actors.a.profileId },
  });
  const profileB = await prisma.artistProfile.findUnique({
    where: { id: inventory.actors.b.profileId },
  });

  const sessionA = await resolveSessionActor(prisma, inventory.tokens.a);
  const sessionB = await resolveSessionActor(prisma, inventory.tokens.b);
  if (sessionA.error || sessionB.error) {
    fail("SESSION_RESOLVE", { a: sessionA, b: sessionB });
  }

  // G5-01
  const g501 = evaluateProfileAdmin(sessionA.actorRef, profileA);
  results["G5-01"] = {
    pass: g501.ok === true,
    detail: g501.ok ? "Actor A administers Profile A" : g501,
  };

  // G5-02
  const g502 = evaluateProfileAdmin(sessionB.actorRef, profileA);
  results["G5-02"] = {
    pass: g502.ok === false && g502.error === "PROFILE_FORBIDDEN",
    detail: g502,
  };

  // G5-03 anonymous
  const anonSession = await resolveSessionActor(prisma, null);
  const g503a = anonSession.error === "UNAUTHENTICATED";
  const g503b = evaluateProfileAdmin("", profileA);
  results["G5-03"] = {
    pass: g503a && g503b.ok === false && g503b.error === "UNAUTHENTICATED",
    detail: { session: anonSession, admin: g503b },
  };

  // Symmetric
  const symB = evaluateProfileAdmin(sessionB.actorRef, profileB);
  const symAonB = evaluateProfileAdmin(sessionA.actorRef, profileB);
  results["SYM-B-owns-B"] = {
    pass: symB.ok === true,
    detail: symB.ok ? "Actor B administers Profile B" : symB,
  };
  results["SYM-A-denied-B"] = {
    pass: symAonB.ok === false && symAonB.error === "PROFILE_FORBIDDEN",
    detail: symAonB,
  };

  // G5-04 dual Chromium contexts
  echo = await startEchoServer();
  const echoUrl = `${echo.origin}/whoami`;

  const fromA = await withChromeContext("a", async (ctx) => {
    await ctx.setSessionCookie(inventory.tokens.a, echo.origin);
    const names = await ctx.listCookieNames(echoUrl);
    const body = await ctx.navigateCollect(echoUrl);
    return { names, body };
  });

  const fromB = await withChromeContext("b", async (ctx) => {
    await ctx.setSessionCookie(inventory.tokens.b, echo.origin);
    const names = await ctx.listCookieNames(echoUrl);
    const body = await ctx.navigateCollect(echoUrl);
    return { names, body };
  });

  // Cross-check: context A must not present B's fingerprint and vice versa.
  const aOk =
    fromA.body?.hasSession === true &&
    fromA.body?.sessionFp === inventory.tokenFingerprints.a &&
    fromA.body?.sessionFp !== inventory.tokenFingerprints.b &&
    fromA.names.includes(COOKIE);
  const bOk =
    fromB.body?.hasSession === true &&
    fromB.body?.sessionFp === inventory.tokenFingerprints.b &&
    fromB.body?.sessionFp !== inventory.tokenFingerprints.a &&
    fromB.names.includes(COOKIE);
  const isolated = aOk && bOk && fromA.body.sessionFp !== fromB.body.sessionFp;

  results["G5-04"] = {
    pass: isolated,
    detail: {
      contextA: {
        cookieNames: fromA.names,
        hasSession: fromA.body.hasSession,
        sessionFp: fromA.body.sessionFp,
      },
      contextB: {
        cookieNames: fromB.names,
        hasSession: fromB.body.hasSession,
        sessionFp: fromB.body.sessionFp,
      },
      expectedFpA: inventory.tokenFingerprints.a,
      expectedFpB: inventory.tokenFingerprints.b,
    },
  };

  const required = ["G5-01", "G5-02", "G5-03", "G5-04", "SYM-B-owns-B", "SYM-A-denied-B"];
  const allPass = required.every((k) => results[k]?.pass === true);

  cleanupReport = await cleanupFixtures(prisma, inventory);
  // Verify cleanup: profiles gone
  const leftA = await prisma.artistProfile.findUnique({
    where: { id: inventory.actors.a.profileId },
  });
  const leftB = await prisma.artistProfile.findUnique({
    where: { id: inventory.actors.b.profileId },
  });
  const cleanupVerified = !leftA && !leftB;

  const summary = {
    ok: allPass && cleanupVerified,
    marker: allPass && cleanupVerified
      ? "MOC_PILOT_002C_D6_G5_A_HARNESS_PASS"
      : "MOC_PILOT_002C_D6_G5_A_HARNESS_BLOCKED",
    authorization: "MOC_PILOT_002C_D6_G5_A_IMPLEMENTATION_AUTHORIZED",
    runId,
    runDir,
    dbTarget,
    chromeBin: CHROME_BIN,
    httpPublishDevActivation: false,
    r2Used: false,
    results,
    cleanupReport,
    cleanupVerified,
    note: "Seeded synthetic sessions; does not prove Privy UI login. Playwright package absent; used system Chrome + CDP via existing ws.",
  };

  fs.writeFileSync(path.join(runDir, "results.json"), JSON.stringify(summary, null, 2), {
    mode: 0o600,
  });
  // Wipe secrets after cleanup
  try {
    fs.rmSync(path.join(runDir, "secrets.json"), { force: true });
  } catch {
    /* ignore */
  }

  console.log(JSON.stringify(summary, null, 2));
  process.exit(allPass && cleanupVerified ? 0 : 2);
} catch (e) {
  try {
    if (inventory) cleanupReport = await cleanupFixtures(prisma, inventory);
  } catch (cleanupErr) {
    console.error(JSON.stringify({ cleanupError: String(cleanupErr) }));
  }
  fail("RUNTIME", String(e?.stack || e));
} finally {
  try {
    if (echo?.server) echo.server.close();
  } catch {
    /* ignore */
  }
  await prisma.$disconnect();
  await pool.end();
}
