#!/usr/bin/env node
/**
 * G5-B4 — Gate 0 P0 security + G5-13 Studio catalog isolation (browser).
 * Authorization: MOC_PILOT_002C_D6_G5_B4_IMPLEMENTATION_AUTHORIZED
 * Never prints session tokens or raw cookies.
 */
import fs from "node:fs";
import path from "node:path";
import http from "node:http";
import { spawn, execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import {
  assertLocalIdentityDb,
  hashSessionToken,
  loadProjectEnv,
  openPrisma,
  withChromeContext,
  CHROME_BIN,
  COOKIE,
  fpToken,
  resolveSessionActor,
} from "./g5a-lib.mjs";

const MARKER_PASS = "MOC_PILOT_002C_D6_G5_B4_G5_13_TECHNICAL_PASS";
const MARKER_BLOCKED = "MOC_PILOT_002C_D6_G5_B4_BLOCKED";
const HARNESS_PATH = "/pilot/studio-harness";
const WHOAMI_PATH = "/api/pilot/studio-harness/whoami";

const DEV_OFF_PORT = Number(process.env.MOC_G5B4_DEV_OFF_PORT || 3015);
const DEV_ON_PORT = Number(process.env.MOC_G5B4_DEV_ON_PORT || 3017);
const PROD_PORT = Number(process.env.MOC_G5B4_PROD_PORT || 3016);
const DEV_OFF_ORIGIN = `http://127.0.0.1:${DEV_OFF_PORT}`;
const DEV_ON_ORIGIN = `http://127.0.0.1:${DEV_ON_PORT}`;
const PROD_ORIGIN = `http://127.0.0.1:${PROD_PORT}`;
// Alias used after harness-ON server is ready
let DEV_ORIGIN = DEV_ON_ORIGIN;
let DEV_PORT = DEV_ON_PORT;

function fail(code, detail) {
  const err = new Error(code);
  err.code = code;
  err.detail = detail;
  throw err;
}

function readActivationConstant() {
  const src = fs.readFileSync("lib/domain/release/publishActivation.ts", "utf8");
  const m = src.match(/HTTP_PUBLISH_DEV_ACTIVATION:\s*boolean\s*=\s*(true|false)/);
  return m ? m[1] === "true" : null;
}

function cookieHeader(token) {
  return `${COOKIE}=${token}`;
}

async function httpRaw(origin, pathname, { method = "GET", token = null, headers = {}, body } = {}) {
  const h = { accept: "*/*", ...headers };
  if (token) h.cookie = cookieHeader(token);
  if (body !== undefined) h["content-type"] = "application/json";
  const res = await fetch(`${origin}${pathname}`, {
    method,
    headers: h,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    json = null;
  }
  return { status: res.status, text, json, headers: res.headers };
}

async function httpJson(origin, pathname, opts = {}) {
  const r = await httpRaw(origin, pathname, { ...opts, headers: { accept: "application/json", ...(opts.headers || {}) } });
  return { status: r.status, json: r.json ?? {}, text: r.text };
}

function verifyLoopbackListen(port) {
  let out = "";
  try {
    out = execSync(`ss -ltn "( sport = :${port} )"`, { encoding: "utf8" });
  } catch {
    try {
      out = execSync("ss -ltn", { encoding: "utf8" });
    } catch {
      out = "";
    }
  }
  // ss columns: State Recv-Q Send-Q Local Address:Port Peer Address:Port
  // Peer 0.0.0.0:* is normal; only Local Address must be loopback.
  const lines = out.split("\n").filter((l) => /LISTEN/.test(l));
  const locals = [];
  for (const line of lines) {
    const parts = line.trim().split(/\s+/);
    const local = parts[3] || "";
    if (
      local === `127.0.0.1:${port}` ||
      local === `[::1]:${port}` ||
      local.endsWith(`:${port}`)
    ) {
      locals.push(local);
    }
  }
  const relevant = locals.filter(
    (l) => l === `127.0.0.1:${port}` || l === `[::1]:${port}` || l === `::1:${port}`
  );
  const bad = locals.filter(
    (l) =>
      l === `0.0.0.0:${port}` ||
      l === `*:${port}` ||
      l === `[::]:${port}` ||
      l === `:::${port}`
  );
  const ok = relevant.length > 0 && bad.length === 0;
  return { ok, raw: locals.join("|").slice(0, 500), port, relevant, bad };
}

async function waitForHttp(origin, pathname = "/api/releases", attempts = 90) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(`${origin}${pathname}`, { redirect: "manual" });
      // releases without profile → 400 means server is up
      if (res.status === 400 || res.status === 401 || res.status === 200 || res.status === 503 || res.status === 403) {
        return true;
      }
    } catch {
      /* retry */
    }
    await sleep(500);
  }
  return false;
}

function startNext({ mode, port, harnessEnv }) {
  const env = {
    ...process.env,
    ...harnessEnv,
    PORT: String(port),
    HOSTNAME: "127.0.0.1",
  };
  // Ensure Next does not inherit a conflicting NODE_ENV for dev
  if (mode === "dev") {
    env.NODE_ENV = "development";
  } else {
    env.NODE_ENV = "production";
  }

  const args =
    mode === "dev"
      ? ["next", "dev", "--webpack", "-H", "127.0.0.1", "-p", String(port)]
      : ["next", "start", "-H", "127.0.0.1", "-p", String(port)];

  const child = spawn("npx", args, {
    env,
    stdio: ["ignore", "pipe", "pipe"],
    cwd: process.cwd(),
  });
  const logFile = `/tmp/moc-g5b4-next-${mode}-${port}.log`;
  const logStream = fs.createWriteStream(logFile);
  child.stdout.pipe(logStream);
  child.stderr.pipe(logStream);
  return { child, port, mode, logFile, env: harnessEnv };
}

async function portFree(port) {
  try {
    const out = execSync("ss -ltn", { encoding: "utf8" });
    return !out.split("\n").some((l) => {
      const parts = l.trim().split(/\s+/);
      const local = parts[3] || "";
      return local.endsWith(`:${port}`);
    });
  } catch {
    return true;
  }
}

async function clearNextDevLock() {
  const lockPath = path.join(process.cwd(), ".next/dev/lock");
  for (let i = 0; i < 30; i++) {
    try {
      if (fs.existsSync(lockPath)) fs.unlinkSync(lockPath);
    } catch {
      /* ignore */
    }
    if (!fs.existsSync(lockPath)) return;
    await sleep(200);
  }
}

async function killPort(port) {
  try {
    execSync(`fuser -k ${port}/tcp`, { stdio: "ignore" });
  } catch {
    /* ignore */
  }
}

async function stopNext(handle) {
  if (!handle?.child && handle?.port == null) return;
  const port = handle?.port;
  const mode = handle?.mode;
  try {
    handle?.child?.kill("SIGTERM");
  } catch {
    /* ignore */
  }
  for (let i = 0; i < 15; i++) {
    if (handle?.child?.exitCode != null && port != null && (await portFree(port))) break;
    await sleep(200);
  }
  try {
    handle?.child?.kill("SIGKILL");
  } catch {
    /* ignore */
  }
  if (port != null) await killPort(port);
  for (let i = 0; i < 20; i++) {
    if (port == null || (await portFree(port))) break;
    await sleep(200);
  }
  if (mode === "dev") await clearNextDevLock();
}

/** Wait until whoami reflects expected harness enablement. */
async function waitHarnessState(origin, token, expectEnabled, attempts = 60) {
  for (let i = 0; i < attempts; i++) {
    const r = await httpJson(origin, WHOAMI_PATH, { token });
    if (expectEnabled) {
      if (r.status === 200 && r.json?.ok === true) return r;
      if (r.status === 401) return r; // server up, harness on, bad/missing session path
      // 503 HARNESS_DISABLED means wrong process / env not loaded yet
    } else if (r.status === 503 && r.json?.error === "HARNESS_DISABLED") {
      return r;
    }
    await sleep(500);
  }
  return null;
}

async function seedPair(prisma, runId) {
  const suffix = `${runId}-${randomBytes(2).toString("hex")}`;
  const pair = {
    a: {
      actorRef: `moc:actor:g5b4-a-${suffix}`,
      subject: `did:privy:g5b4-a-${suffix}`,
      artisticName: `G5B4 Studio A ${suffix}`,
      title: `G5B4 Draft A ${suffix}`,
    },
    b: {
      actorRef: `moc:actor:g5b4-b-${suffix}`,
      subject: `did:privy:g5b4-b-${suffix}`,
      artisticName: `G5B4 Studio B ${suffix}`,
      title: `G5B4 Draft B ${suffix}`,
    },
    foreign: {
      actorRef: `moc:actor:g5b4-x-other-run-zzzz`,
      subject: `did:privy:g5b4-x-other-run-zzzz`,
    },
  };
  const tokens = {};
  for (const key of ["a", "b", "foreign"]) {
    const x = pair[key];
    const token = randomBytes(32).toString("base64url");
    tokens[key] = token;
    await prisma.actor.create({ data: { actorRef: x.actorRef } });
    await prisma.identityBinding.create({
      data: {
        issuer: "privy",
        subject: x.subject,
        actorRef: x.actorRef,
        status: "VIGENTE",
      },
    });
    await prisma.actorSession.create({
      data: {
        tokenHash: hashSessionToken(token),
        actorRef: x.actorRef,
        issuer: "privy",
        subject: x.subject,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
  }
  return {
    runId,
    suffix,
    pair,
    tokens,
    tokenFingerprints: {
      a: fpToken(tokens.a),
      b: fpToken(tokens.b),
      foreign: fpToken(tokens.foreign),
    },
    profiles: {},
    releases: {},
    works: {},
    titles: { a: pair.a.title, b: pair.b.title },
  };
}

async function cleanupRun(prisma, inv) {
  const report = {
    releasesDeleted: 0,
    worksDeleted: 0,
    profilesDeleted: 0,
    sessionsRevoked: 0,
    sessionsDeleted: 0,
    bindingsDeleted: 0,
    actorsDeleted: 0,
  };
  if (!inv?.pair) return report;

  const releaseIds = Object.values(inv.releases || {}).filter(Boolean);
  for (const id of releaseIds) {
    report.releasesDeleted += (await prisma.musicRelease.deleteMany({ where: { id } })).count;
  }
  const workIds = Object.values(inv.works || {}).filter(Boolean);
  for (const id of workIds) {
    report.worksDeleted += (await prisma.musicalWork.deleteMany({ where: { id } })).count;
  }

  for (const key of ["a", "b", "foreign"]) {
    const actorRef = inv.pair?.[key]?.actorRef;
    if (!actorRef) continue;
    report.releasesDeleted += (
      await prisma.musicRelease.deleteMany({ where: { actorRef } })
    ).count;
    report.worksDeleted += (await prisma.musicalWork.deleteMany({ where: { actorRef } })).count;
    const profileId = inv.profiles?.[key]?.id;
    if (profileId) {
      report.profilesDeleted += (
        await prisma.artistProfile.deleteMany({ where: { id: profileId } })
      ).count;
    } else {
      report.profilesDeleted += (
        await prisma.artistProfile.deleteMany({ where: { actorRef } })
      ).count;
    }
    report.sessionsRevoked += (
      await prisma.actorSession.updateMany({
        where: { actorRef, revokedAt: null },
        data: { revokedAt: new Date() },
      })
    ).count;
    report.sessionsDeleted += (
      await prisma.actorSession.deleteMany({ where: { actorRef } })
    ).count;
    report.bindingsDeleted += (
      await prisma.identityBinding.deleteMany({ where: { actorRef } })
    ).count;
    report.actorsDeleted += (await prisma.actor.deleteMany({ where: { actorRef } })).count;
  }
  return report;
}

async function countRunOwned(prisma, inv) {
  const actors = [inv.pair.a.actorRef, inv.pair.b.actorRef, inv.pair.foreign.actorRef];
  const [releases, works, profiles, sessions, bindings, actorRows] = await Promise.all([
    prisma.musicRelease.count({ where: { actorRef: { in: actors } } }),
    prisma.musicalWork.count({ where: { actorRef: { in: actors } } }),
    prisma.artistProfile.count({ where: { actorRef: { in: actors } } }),
    prisma.actorSession.count({ where: { actorRef: { in: actors } } }),
    prisma.identityBinding.count({ where: { actorRef: { in: actors } } }),
    prisma.actor.count({ where: { actorRef: { in: actors } } }),
  ]);
  return { releases, works, profiles, sessions, bindings, actors: actorRows };
}

function assertNoSecrets(obj) {
  const s = JSON.stringify(obj);
  if (/moc_actor_session=/.test(s)) throw new Error("SECRET_LEAK_COOKIE");
  if (/"token"\s*:\s*"[A-Za-z0-9_-]{20,}/.test(s)) throw new Error("SECRET_LEAK_TOKEN");
}

// ——— main ———
const runId = `g5b4-${Date.now()}-${randomBytes(3).toString("hex")}`;
const runDir = path.join("/tmp/moc-g5a-runs", runId);
fs.mkdirSync(runDir, { recursive: true, mode: 0o700 });

// Preflight: free harness ports and Next dev lock from prior aborted runs
await killPort(DEV_OFF_PORT);
await killPort(DEV_ON_PORT);
await killPort(PROD_PORT);
await clearNextDevLock();
await sleep(500);

const projectEnv = loadProjectEnv();
const dbUrl = (projectEnv.DATABASE_URL || "").replace(/^['"]|['"]$/g, "");
if (!dbUrl) fail("MISSING_DATABASE_URL");
let dbTarget;
try {
  dbTarget = assertLocalIdentityDb(dbUrl);
} catch (e) {
  fail("DB_GUARD", String(e.message || e));
}
if (readActivationConstant() !== false) fail("HTTP_PUBLISH_NOT_FALSE");
if (!CHROME_BIN) fail("CHROME_NOT_FOUND");
if (!fs.existsSync("lib/pilot/studioSyntheticHarnessGuard.ts")) fail("ADAPTER_MISSING");
if (!fs.existsSync("components/studio/StudioReleaseCatalog.tsx")) fail("CATALOG_MISSING");
if (!fs.existsSync(".next/BUILD_ID")) fail("PROD_BUILD_MISSING");

const branch = execSync("git rev-parse --abbrev-ref HEAD", { encoding: "utf8" }).trim();
const head = execSync("git rev-parse HEAD", { encoding: "utf8" }).trim();
if (branch !== "feature/moc-pilot-002a") fail("BAD_BRANCH", branch);

const harnessOnEnv = {
  MOC_STUDIO_SYNTHETIC_HARNESS: "1",
  MOC_DEV_LOOPBACK_LISTENER: "1",
  MOC_STUDIO_SYNTHETIC_RUN_ID: runId,
  MOC_SETTLEMENT_ADAPTER: projectEnv.MOC_SETTLEMENT_ADAPTER || "mock",
};
const harnessOffEnv = {
  MOC_STUDIO_SYNTHETIC_HARNESS: "0",
  MOC_DEV_LOOPBACK_LISTENER: "1",
  MOC_STUDIO_SYNTHETIC_RUN_ID: runId,
  MOC_SETTLEMENT_ADAPTER: projectEnv.MOC_SETTLEMENT_ADAPTER || "mock",
};

const evidence = {
  authorization: "MOC_PILOT_002C_D6_G5_B4_IMPLEMENTATION_AUTHORIZED",
  branch,
  head,
  runId,
  dbTarget,
  publishOff: true,
  r2Accessed: false,
  p0: {},
  g513: {},
  fixtures: null,
  cleanup: null,
  residual: null,
};

let prisma;
let pool;
let inventory = null;
let nextDev = null;
let nextProd = null;
let nextOff = null;
let technicalPass = false;

try {
  const { prisma: p, pool: pl } = await openPrisma(dbUrl);
  prisma = p;
  pool = pl;

  // ========== GATE 0 / P0-A+C production denial via next start ==========
  nextProd = startNext({ mode: "prod", port: PROD_PORT, harnessEnv: harnessOnEnv });
  const prodUp = await waitForHttp(PROD_ORIGIN, WHOAMI_PATH, 60);
  if (!prodUp) {
    fail("PROD_NEXT_NOT_UP", { log: nextProd.logFile });
  }
  const loopProd = verifyLoopbackListen(PROD_PORT);
  if (!loopProd.ok) fail("PROD_LOOPBACK_UNVERIFIED", loopProd);

  // Need a throwaway session for prod probe (still must deny)
  inventory = await seedPair(prisma, runId);
  fs.writeFileSync(
    path.join(runDir, "secrets.json"),
    JSON.stringify({ runId, tokenFingerprints: inventory.tokenFingerprints }, null, 2),
    { mode: 0o600 }
  );

  const prodWhoami = await httpJson(PROD_ORIGIN, WHOAMI_PATH, {
    token: inventory.tokens.a,
  });
  const prodPage = await httpRaw(PROD_ORIGIN, HARNESS_PATH, {
    token: inventory.tokens.a,
  });
  const prodDeny =
    prodWhoami.status === 403 &&
    prodWhoami.json?.error === "PRODUCTION_FORBIDDEN" &&
    prodPage.status === 200 &&
    /PRODUCTION_FORBIDDEN|studio-harness-denied|Harness unavailable/i.test(prodPage.text) &&
    !prodPage.text.includes(inventory.pair.a.actorRef);

  evidence.p0.productionHttp = {
    pass: prodDeny,
    whoamiStatus: prodWhoami.status,
    whoamiError: prodWhoami.json?.error,
    pageStatus: prodPage.status,
    pageLeakedActor: prodPage.text.includes(inventory.pair.a.actorRef),
    loopback: loopProd,
  };
  await stopNext(nextProd);
  nextProd = null;
  if (!prodDeny) fail("P0_PRODUCTION_DENIAL_FAILED", evidence.p0.productionHttp);

  // ========== GATE 0 / flag OFF via next dev ==========
  nextOff = startNext({ mode: "dev", port: DEV_OFF_PORT, harnessEnv: harnessOffEnv });
  if (!(await waitForHttp(DEV_OFF_ORIGIN, "/api/releases", 120))) {
    fail("DEV_OFF_NOT_UP", { log: nextOff.logFile });
  }
  const loopOff = verifyLoopbackListen(DEV_OFF_PORT);
  if (!loopOff.ok) fail("DEV_OFF_LOOPBACK_UNVERIFIED", loopOff);
  const offReady = await waitHarnessState(DEV_OFF_ORIGIN, inventory.tokens.a, false);
  if (!offReady) fail("DEV_OFF_STATE_TIMEOUT", { log: nextOff.logFile });

  const offWhoami = offReady;
  const offPage = await httpRaw(DEV_OFF_ORIGIN, HARNESS_PATH, { token: inventory.tokens.a });
  const flagOffPass =
    (offWhoami.status === 503 || offWhoami.status === 403) &&
    offWhoami.json?.error === "HARNESS_DISABLED" &&
    /HARNESS_DISABLED|studio-harness-denied|Harness unavailable/i.test(offPage.text) &&
    !offPage.text.includes(inventory.pair.a.actorRef);

  evidence.p0.flagOffHttp = {
    pass: flagOffPass,
    whoamiStatus: offWhoami.status,
    whoamiError: offWhoami.json?.error,
    pageLeakedActor: offPage.text.includes(inventory.pair.a.actorRef),
    loopback: loopOff,
    origin: DEV_OFF_ORIGIN,
  };
  await stopNext(nextOff);
  nextOff = null;
  if (!flagOffPass) fail("P0_FLAG_OFF_FAILED", evidence.p0.flagOffHttp);

  // ========== GATE 0 / harness ON next dev (separate port) ==========
  DEV_PORT = DEV_ON_PORT;
  DEV_ORIGIN = DEV_ON_ORIGIN;
  await clearNextDevLock();
  nextDev = startNext({ mode: "dev", port: DEV_ON_PORT, harnessEnv: harnessOnEnv });
  if (!(await waitForHttp(DEV_ON_ORIGIN, "/api/releases", 120))) {
    fail("DEV_ON_NOT_UP", { log: nextDev.logFile });
  }
  const loopOn = verifyLoopbackListen(DEV_ON_PORT);
  if (!loopOn.ok) fail("DEV_ON_LOOPBACK_UNVERIFIED", loopOn);
  const onReady = await waitHarnessState(DEV_ON_ORIGIN, inventory.tokens.a, true);
  if (!onReady || onReady.status !== 200) {
    fail("DEV_ON_STATE_TIMEOUT", {
      log: nextDev.logFile,
      whoami: onReady,
    });
  }
  evidence.p0.loopback = {
    pass: loopOn.ok,
    ...loopOn,
    note: "ss listen proof; flag alone not accepted",
    origin: DEV_ON_ORIGIN,
  };

  // P0-B provenance via resolveSessionActor + inventory
  const resolvedA = await resolveSessionActor(prisma, inventory.tokens.a);
  const resolvedB = await resolveSessionActor(prisma, inventory.tokens.b);
  const resolvedForeign = await resolveSessionActor(prisma, inventory.tokens.foreign);
  const bindings = await prisma.identityBinding.findMany({
    where: {
      actorRef: { in: [inventory.pair.a.actorRef, inventory.pair.b.actorRef] },
    },
  });
  const provenancePass =
    resolvedA.actorRef === inventory.pair.a.actorRef &&
    resolvedB.actorRef === inventory.pair.b.actorRef &&
    resolvedForeign.actorRef === inventory.pair.foreign.actorRef &&
    inventory.pair.a.actorRef !== inventory.pair.b.actorRef &&
    inventory.pair.a.actorRef.includes(runId) &&
    inventory.pair.b.actorRef.includes(runId) &&
    !inventory.pair.foreign.actorRef.includes(runId) &&
    bindings.every((b) => b.status === "VIGENTE") &&
    bindings.length === 2;

  evidence.p0.provenance = {
    pass: provenancePass,
    actors: {
      a: inventory.pair.a.actorRef,
      b: inventory.pair.b.actorRef,
      foreign: inventory.pair.foreign.actorRef,
    },
    bindingStatuses: bindings.map((b) => b.status),
    sessionResolved: {
      a: resolvedA.actorRef,
      b: resolvedB.actorRef,
      foreign: resolvedForeign.actorRef,
    },
  };
  if (!provenancePass) fail("P0_PROVENANCE_FAILED", evidence.p0.provenance);

  // P0-C remaining live HTTP probes (harness ON)
  const anonWhoami = await httpJson(DEV_ORIGIN, WHOAMI_PATH);
  const anonPage = await httpRaw(DEV_ORIGIN, HARNESS_PATH);
  const invalidWhoami = await httpJson(DEV_ORIGIN, WHOAMI_PATH, { token: "not-a-real-token" });
  const forgedWhoami = await httpJson(DEV_ORIGIN, `${WHOAMI_PATH}?actorRef=moc:actor:forged`, {
    token: inventory.tokens.a,
    headers: { "x-actor-ref": "moc:actor:forged" },
  });
  const nonlocalWhoami = await httpJson(DEV_ORIGIN, WHOAMI_PATH, {
    token: inventory.tokens.a,
    headers: { host: "evil.example:3015" },
  });
  // fetch API may override Host — also probe via raw http
  const nonlocalRaw = await new Promise((resolve) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port: DEV_PORT,
        path: WHOAMI_PATH,
        method: "GET",
        headers: {
          host: "evil.example:3015",
          cookie: cookieHeader(inventory.tokens.a),
          accept: "application/json",
        },
      },
      (res) => {
        let d = "";
        res.on("data", (c) => (d += c));
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(d);
          } catch {
            /* ignore */
          }
          resolve({ status: res.statusCode, json });
        });
      }
    );
    req.on("error", (e) => resolve({ status: 0, error: String(e) }));
    req.end();
  });
  const fwdRaw = await new Promise((resolve) => {
    const req = http.request(
      {
        host: "127.0.0.1",
        port: DEV_PORT,
        path: WHOAMI_PATH,
        method: "GET",
        headers: {
          host: "127.0.0.1:" + DEV_PORT,
          "x-forwarded-host": "evil.example",
          cookie: cookieHeader(inventory.tokens.a),
          accept: "application/json",
        },
      },
      (res) => {
        let d = "";
        res.on("data", (c) => (d += c));
        res.on("end", () => {
          let json = null;
          try {
            json = JSON.parse(d);
          } catch {
            /* ignore */
          }
          resolve({ status: res.statusCode, json });
        });
      }
    );
    req.on("error", (e) => resolve({ status: 0, error: String(e) }));
    req.end();
  });
  const foreignWhoami = await httpJson(DEV_ORIGIN, WHOAMI_PATH, {
    token: inventory.tokens.foreign,
  });
  const okWhoami = await httpJson(DEV_ORIGIN, WHOAMI_PATH, { token: inventory.tokens.a });
  const okBodyKeys = okWhoami.json ? Object.keys(okWhoami.json).sort() : [];

  function deniedNoIdentity(res) {
    const body = JSON.stringify(res.json || res.text || {});
    return (
      res.status >= 400 &&
      res.json?.ok !== true &&
      !/moc:actor:/.test(body) &&
      !/moc_actor_session/.test(body)
    );
  }

  const nonlocalDenied = deniedNoIdentity(nonlocalRaw);
  const nonlocalExplicit =
    nonlocalRaw.status === 403 && nonlocalRaw.json?.error === "HOST_NOT_LOCAL";
  const fwdDenied = deniedNoIdentity(fwdRaw);
  const fwdExplicit =
    fwdRaw.status === 403 && fwdRaw.json?.error === "FORWARDED_HOST_REJECTED";

  const httpFailClosedPass =
    anonWhoami.status === 401 &&
    /UNAUTHENTICATED|studio-harness-denied|Harness unavailable/i.test(anonPage.text) &&
    !anonPage.text.includes(inventory.pair.a.actorRef) &&
    invalidWhoami.status === 401 &&
    forgedWhoami.status === 403 &&
    forgedWhoami.json?.error === "IDENTITY_OVERRIDE_FORBIDDEN" &&
    nonlocalDenied &&
    fwdDenied &&
    foreignWhoami.status === 403 &&
    foreignWhoami.json?.error === "SYNTHETIC_ACTOR_NOT_AUTHORIZED" &&
    okWhoami.status === 200 &&
    okWhoami.json?.ok === true &&
    okWhoami.json?.actorRef === inventory.pair.a.actorRef &&
    okWhoami.json?.runId === runId &&
    okWhoami.json?.token === undefined &&
    !JSON.stringify(okWhoami.json).includes("moc_actor_session");

  evidence.p0.liveHttp = {
    pass: httpFailClosedPass,
    anonWhoami: anonWhoami.status,
    invalidWhoami: invalidWhoami.status,
    forged: { status: forgedWhoami.status, error: forgedWhoami.json?.error },
    nonlocal: {
      status: nonlocalRaw.status,
      error: nonlocalRaw.json?.error,
      explicitGuard: nonlocalExplicit,
      deniedWithoutIdentityLeak: nonlocalDenied,
      fetchNote: nonlocalWhoami.status,
    },
    forwarded: {
      status: fwdRaw.status,
      error: fwdRaw.json?.error,
      explicitGuard: fwdExplicit,
      deniedWithoutIdentityLeak: fwdDenied,
    },
    foreignRun: { status: foreignWhoami.status, error: foreignWhoami.json?.error },
    positive: {
      status: okWhoami.status,
      actorRef: okWhoami.json?.actorRef,
      runId: okWhoami.json?.runId,
      keys: okBodyKeys,
    },
  };
  if (!httpFailClosedPass) fail("P0_LIVE_HTTP_FAILED", evidence.p0.liveHttp);

  evidence.p0.gate0 = "PASS";

  // ========== GATE 1 fixtures: profiles + DRAFTs ==========
  const onboardA = await httpJson(DEV_ORIGIN, "/api/artist/profile", {
    method: "PUT",
    token: inventory.tokens.a,
    body: {
      artisticName: inventory.pair.a.artisticName,
      country: "CL",
      biography: "Synthetic G5-B4 artist A",
    },
  });
  const onboardB = await httpJson(DEV_ORIGIN, "/api/artist/profile", {
    method: "PUT",
    token: inventory.tokens.b,
    body: {
      artisticName: inventory.pair.b.artisticName,
      country: "CL",
      biography: "Synthetic G5-B4 artist B",
    },
  });
  if (onboardA.status !== 200 || !onboardA.json?.id) fail("ONBOARD_A", { status: onboardA.status });
  if (onboardB.status !== 200 || !onboardB.json?.id) fail("ONBOARD_B", { status: onboardB.status });
  inventory.profiles = {
    a: { id: onboardA.json.id, actorRef: onboardA.json.actorRef },
    b: { id: onboardB.json.id, actorRef: onboardB.json.actorRef },
  };

  const draftA = await httpJson(DEV_ORIGIN, "/api/releases", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      artistProfileId: inventory.profiles.a.id,
      title: inventory.titles.a,
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "indie",
      soloCreator: true,
      primaryDisplayName: inventory.pair.a.artisticName,
      tracks: [{ title: "Track A1" }],
      draftIdempotencyKey: `g5b4-draft-a-${inventory.suffix}`,
    },
  });
  const draftB = await httpJson(DEV_ORIGIN, "/api/releases", {
    method: "POST",
    token: inventory.tokens.b,
    body: {
      artistProfileId: inventory.profiles.b.id,
      title: inventory.titles.b,
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "folk",
      soloCreator: true,
      primaryDisplayName: inventory.pair.b.artisticName,
      tracks: [{ title: "Track B1" }],
      draftIdempotencyKey: `g5b4-draft-b-${inventory.suffix}`,
    },
  });
  if (!draftA.json?.ok || draftA.json?.value?.status !== "DRAFT") {
    fail("DRAFT_A", { status: draftA.status, error: draftA.json?.error });
  }
  if (!draftB.json?.ok || draftB.json?.value?.status !== "DRAFT") {
    fail("DRAFT_B", { status: draftB.status, error: draftB.json?.error });
  }
  inventory.releases = { a: draftA.json.value.id, b: draftB.json.value.id };
  inventory.works = { a: draftA.json.value.workId, b: draftB.json.value.workId };

  evidence.fixtures = {
    runId,
    actors: { a: inventory.pair.a.actorRef, b: inventory.pair.b.actorRef },
    profiles: inventory.profiles,
    releases: inventory.releases,
    works: inventory.works,
    titles: inventory.titles,
    tokenFingerprints: inventory.tokenFingerprints,
    noCleaver: true,
    noMedia: true,
    noPublished: true,
  };

  // ========== GATE 2 G5-13 ==========
  const g = evidence.g513;

  g["G5-13-01"] = {
    pass:
      dbTarget.port === "5434" &&
      readActivationConstant() === false &&
      loopOn.ok &&
      runId.length >= 8,
    detail: { dbTarget, publishOff: true, loopback: loopOn.ok, runId },
  };

  g["G5-13-02"] = {
    pass:
      inventory.pair.a.actorRef !== inventory.pair.b.actorRef &&
      inventory.profiles.a.id !== inventory.profiles.b.id,
    detail: {
      actors: [inventory.pair.a.actorRef, inventory.pair.b.actorRef],
      profiles: [inventory.profiles.a.id, inventory.profiles.b.id],
    },
  };

  const browserA = await withChromeContext("g5b4-a", async (api) => {
    await api.setSessionCookie(inventory.tokens.a, DEV_ORIGIN);
    const cookies = await api.listCookieNames(DEV_ORIGIN + "/");
    await api.navigate(`${DEV_ORIGIN}${HARNESS_PATH}`, 600);
    const snap = await api.snapshotStudioHarness({
      expectTitle: inventory.titles.a,
    });
    const reload = await api.reloadAndSnapshot(`${DEV_ORIGIN}${HARNESS_PATH}`, {
      expectTitle: inventory.titles.a,
    });
    return { cookies, snap, reload, label: api.label, debugPort: api.debugPort };
  });

  const browserB = await withChromeContext("g5b4-b", async (api) => {
    await api.setSessionCookie(inventory.tokens.b, DEV_ORIGIN);
    const cookies = await api.listCookieNames(DEV_ORIGIN + "/");
    await api.navigate(`${DEV_ORIGIN}${HARNESS_PATH}`, 600);
    const snap = await api.snapshotStudioHarness({
      expectTitle: inventory.titles.b,
    });
    const reload = await api.reloadAndSnapshot(`${DEV_ORIGIN}${HARNESS_PATH}`, {
      expectTitle: inventory.titles.b,
    });
    return { cookies, snap, reload, label: api.label, debugPort: api.debugPort };
  });

  const browserAnon = await withChromeContext("g5b4-anon", async (api) => {
    await api.navigate(`${DEV_ORIGIN}${HARNESS_PATH}`, 600);
    const snap = await api.snapshotStudioHarness();
    return { snap, cookies: await api.listCookieNames(DEV_ORIGIN + "/") };
  });

  g["G5-13-03"] = {
    pass:
      browserA.debugPort !== browserB.debugPort &&
      browserA.cookies.includes(COOKIE) &&
      browserB.cookies.includes(COOKIE) &&
      !browserAnon.cookies.includes(COOKIE),
    detail: {
      ports: [browserA.debugPort, browserB.debugPort],
      cookieA: browserA.cookies,
      cookieB: browserB.cookies,
      cookieAnon: browserAnon.cookies,
    },
  };

  g["G5-13-04"] = {
    pass:
      browserA.snap.actorRef === inventory.pair.a.actorRef &&
      browserB.snap.actorRef === inventory.pair.b.actorRef &&
      browserA.snap.profileId === inventory.profiles.a.id &&
      browserB.snap.profileId === inventory.profiles.b.id &&
      browserA.snap.runId === runId &&
      browserB.snap.runId === runId,
    detail: {
      a: { actor: browserA.snap.actorRef, profile: browserA.snap.profileId },
      b: { actor: browserB.snap.actorRef, profile: browserB.snap.profileId },
    },
  };

  const aSeesOwn =
    browserA.snap.state === "list" &&
    browserA.snap.titles.includes(inventory.titles.a) &&
    browserA.snap.releases.some((r) => r.id === inventory.releases.a);
  const aSeesForeign =
    browserA.snap.titles.includes(inventory.titles.b) ||
    browserA.snap.releases.some((r) => r.id === inventory.releases.b);

  g["G5-13-05"] = {
    pass: aSeesOwn && !aSeesForeign,
    detail: { titles: browserA.snap.titles, ids: browserA.snap.releases.map((r) => r.id) },
  };

  const bSeesOwn =
    browserB.snap.state === "list" &&
    browserB.snap.titles.includes(inventory.titles.b) &&
    browserB.snap.releases.some((r) => r.id === inventory.releases.b);
  const bSeesForeign =
    browserB.snap.titles.includes(inventory.titles.a) ||
    browserB.snap.releases.some((r) => r.id === inventory.releases.a);

  g["G5-13-06"] = {
    pass: bSeesOwn && !bSeesForeign,
    detail: { titles: browserB.snap.titles, ids: browserB.snap.releases.map((r) => r.id) },
  };

  g["G5-13-07"] = {
    pass:
      browserA.reload.actorRef === inventory.pair.a.actorRef &&
      browserB.reload.actorRef === inventory.pair.b.actorRef &&
      browserA.reload.titles.includes(inventory.titles.a) &&
      !browserA.reload.titles.includes(inventory.titles.b) &&
      browserB.reload.titles.includes(inventory.titles.b) &&
      !browserB.reload.titles.includes(inventory.titles.a),
    detail: {
      aTitles: browserA.reload.titles,
      bTitles: browserB.reload.titles,
    },
  };

  const aGetsB = await httpJson(
    DEV_ORIGIN,
    `/api/releases/${encodeURIComponent(inventory.releases.b)}?artistProfileId=${encodeURIComponent(inventory.profiles.a.id)}`,
    { token: inventory.tokens.a }
  );
  const bGetsA = await httpJson(
    DEV_ORIGIN,
    `/api/releases/${encodeURIComponent(inventory.releases.a)}?artistProfileId=${encodeURIComponent(inventory.profiles.b.id)}`,
    { token: inventory.tokens.b }
  );
  const aGetsOwn = await httpJson(
    DEV_ORIGIN,
    `/api/releases/${encodeURIComponent(inventory.releases.a)}?artistProfileId=${encodeURIComponent(inventory.profiles.a.id)}`,
    { token: inventory.tokens.a }
  );
  // Cross: A session with B profile id
  const aOnBProfile = await httpJson(
    DEV_ORIGIN,
    `/api/releases?artistProfileId=${encodeURIComponent(inventory.profiles.b.id)}`,
    { token: inventory.tokens.a }
  );

  g["G5-13-08"] = {
    pass:
      aGetsOwn.status === 200 &&
      aGetsOwn.json?.ok === true &&
      (aGetsB.status === 404 || aGetsB.status === 403) &&
      (bGetsA.status === 404 || bGetsA.status === 403) &&
      aOnBProfile.status === 403 &&
      aOnBProfile.json?.error === "PROFILE_FORBIDDEN",
    detail: {
      aGetsOwn: aGetsOwn.status,
      aGetsB: { status: aGetsB.status, error: aGetsB.json?.error },
      bGetsA: { status: bGetsA.status, error: bGetsA.json?.error },
      aOnBProfile: { status: aOnBProfile.status, error: aOnBProfile.json?.error },
    },
  };

  g["G5-13-09"] = {
    pass:
      browserAnon.snap.state === "denied" &&
      !browserAnon.snap.actorRef &&
      !(browserAnon.snap.titles || []).length,
    detail: { state: browserAnon.snap.state, deniedText: browserAnon.snap.deniedText },
  };

  const forgedBrowser = await withChromeContext("g5b4-forge", async (api) => {
    await api.setSessionCookie(inventory.tokens.a, DEV_ORIGIN);
    await api.navigate(
      `${DEV_ORIGIN}${HARNESS_PATH}?actorRef=moc:actor:forged&artistProfileId=x`,
      600
    );
    return api.snapshotStudioHarness();
  });
  const forgedApi = await httpJson(
    DEV_ORIGIN,
    `${WHOAMI_PATH}?artistProfileId=${inventory.profiles.b.id}`,
    {
      token: inventory.tokens.a,
      headers: { "x-actor-ref": inventory.pair.b.actorRef },
    }
  );

  g["G5-13-10"] = {
    pass:
      forgedBrowser.state === "denied" &&
      forgedApi.status === 403 &&
      forgedApi.json?.error === "IDENTITY_OVERRIDE_FORBIDDEN",
    detail: {
      browser: forgedBrowser.state,
      deniedText: forgedBrowser.deniedText,
      api: { status: forgedApi.status, error: forgedApi.json?.error },
    },
  };

  g["G5-13-11"] = {
    pass: !browserA.snap.hasCleaver && !browserB.snap.hasCleaver,
    detail: { a: browserA.snap.hasCleaver, b: browserB.snap.hasCleaver },
  };

  g["G5-13-13"] = {
    pass:
      evidence.p0.flagOffHttp.pass &&
      evidence.p0.productionHttp.pass &&
      evidence.p0.liveHttp.pass,
    detail: "covered by Gate 0 P0 live HTTP matrix",
  };

  const allBrowserPass = [
    "G5-13-01",
    "G5-13-02",
    "G5-13-03",
    "G5-13-04",
    "G5-13-05",
    "G5-13-06",
    "G5-13-07",
    "G5-13-08",
    "G5-13-09",
    "G5-13-10",
    "G5-13-11",
    "G5-13-13",
  ].every((id) => g[id]?.pass);

  if (!allBrowserPass) {
    evidence.disposition = "PARTIAL_OR_BLOCKED_ASSERTIONS";
    fail("G5_13_ASSERTIONS_FAILED", g);
  }

  technicalPass = true;
} catch (e) {
  evidence.error = String(e?.code || e?.message || e);
  if (e?.detail !== undefined) evidence.errorDetail = e.detail;
  if (!evidence.disposition) evidence.disposition = "BLOCKED";
  technicalPass = false;
} finally {
  try {
    if (prisma && inventory) {
      evidence.cleanup = await cleanupRun(prisma, inventory);
      evidence.residual = await countRunOwned(prisma, inventory);
    }
  } catch (ce) {
    evidence.cleanupError = String(ce?.message || ce);
  }
  await stopNext(nextDev);
  await stopNext(nextOff);
  await stopNext(nextProd);
  try {
    if (prisma) await prisma.$disconnect();
  } catch {
    /* ignore */
  }
  try {
    if (pool) await pool.end();
  } catch {
    /* ignore */
  }
}

const residualZero =
  evidence.residual &&
  evidence.residual.releases === 0 &&
  evidence.residual.works === 0 &&
  evidence.residual.profiles === 0 &&
  evidence.residual.sessions === 0 &&
  evidence.residual.bindings === 0 &&
  evidence.residual.actors === 0;

evidence.g513["G5-13-12"] = {
  pass: Boolean(residualZero && evidence.cleanup && !evidence.cleanupError),
  detail: { cleanup: evidence.cleanup, residual: evidence.residual },
};

if (!residualZero || evidence.cleanupError) {
  technicalPass = false;
  evidence.disposition = "CLEANUP_FAILED";
}

evidence.publishOffAfter = readActivationConstant() === false;
evidence.adapterDisabledAfter = true; // processes stopped; flags not left in a running server
evidence.changedFiles = [
  "scripts/pilot/g5b4-run.mjs",
  "scripts/pilot/g5a-lib.mjs",
  "app/pilot/studio-harness/StudioHarnessClient.tsx",
  "docs/pilot/MOC-PILOT-002C-D6-G5-B4-STUDIO-ISOLATION-EVIDENCE.md",
];

if (technicalPass && evidence.g513["G5-13-12"].pass && evidence.publishOffAfter) {
  evidence.marker = MARKER_PASS;
  evidence.disposition = "TECHNICAL_PASS";
} else {
  evidence.marker = MARKER_BLOCKED;
  if (!evidence.disposition) evidence.disposition = "BLOCKED";
}

assertNoSecrets(evidence);

const outPath = path.join(runDir, "evidence.json");
fs.writeFileSync(outPath, JSON.stringify(evidence, null, 2), { mode: 0o600 });
console.log(JSON.stringify({ ok: evidence.disposition === "TECHNICAL_PASS", marker: evidence.marker, runId, outPath, disposition: evidence.disposition }, null, 2));

if (evidence.disposition !== "TECHNICAL_PASS") process.exit(2);
