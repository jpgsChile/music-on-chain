/**
 * G5-A shared helpers — DEV only.
 * Chromium via system Google Chrome + CDP (ws already in tree).
 * Never prints session tokens or full cookie values.
 */
import fs from "node:fs";
import http from "node:http";
import { createHash, randomBytes } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { createRequire } from "node:module";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

const require = createRequire(import.meta.url);
const WebSocket = require("ws");

export const COOKIE = "moc_actor_session";
export const CHROME_BIN =
  process.env.MOC_G5A_CHROME ||
  ["/usr/bin/google-chrome-stable", "/usr/bin/google-chrome"].find((p) => fs.existsSync(p));

export function loadEnvFile(p) {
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

export function loadProjectEnv() {
  return { ...loadEnvFile(".env"), ...loadEnvFile(".env.local") };
}

export function assertLocalIdentityDb(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    throw new Error("BAD_DATABASE_URL");
  }
  const host = u.hostname;
  const port = u.port || "5432";
  const db = u.pathname.replace(/^\//, "").split("?")[0];
  if (host !== "127.0.0.1" && host !== "localhost") {
    throw new Error(`REFUSED_NON_LOCAL_HOST:${host}`);
  }
  if (port !== "5434") {
    throw new Error(`REFUSED_NON_DEV_PORT:${port}`);
  }
  if (db !== "moc_pilot_identity") {
    throw new Error(`REFUSED_NON_DEV_DB:${db}`);
  }
  return { host: "127.0.0.1", port: "5434", db: "moc_pilot_identity" };
}

export function fpToken(token) {
  return createHash("sha256").update(token).digest("hex").slice(0, 12);
}

export function hashSessionToken(token) {
  return createHash("sha256").update(token).digest("hex");
}

/** Mirrors lib/auth/requireProfileAdmin.ts evaluateProfileAdmin (G1). */
export function evaluateProfileAdmin(verifiedSessionActorRef, profile) {
  const actorRef = verifiedSessionActorRef?.trim();
  if (!actorRef) return { ok: false, error: "UNAUTHENTICATED", status: 401 };
  if (!profile) return { ok: false, error: "PROFILE_NOT_FOUND", status: 404 };
  if (!profile.actorRef) return { ok: false, error: "PROFILE_UNASSIGNED", status: 403 };
  if (profile.actorRef !== actorRef) {
    return { ok: false, error: "PROFILE_FORBIDDEN", status: 403 };
  }
  return { ok: true, profile };
}

export async function openPrisma(url) {
  const pool = new pg.Pool({ connectionString: url, max: 4 });
  const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
  return { prisma, pool };
}

export async function resolveSessionActor(prisma, token) {
  if (!token) return { error: "UNAUTHENTICATED", status: 401 };
  const row = await prisma.actorSession.findUnique({
    where: { tokenHash: hashSessionToken(token) },
  });
  if (!row || row.revokedAt) return { error: "UNAUTHENTICATED", status: 401 };
  if (row.expiresAt.getTime() <= Date.now()) {
    return { error: "UNAUTHENTICATED", status: 401 };
  }
  const binding = await prisma.identityBinding.findUnique({
    where: { issuer_subject: { issuer: row.issuer, subject: row.subject } },
  });
  if (!binding || binding.status !== "VIGENTE" || binding.actorRef !== row.actorRef) {
    return { error: "UNAUTHENTICATED", status: 401 };
  }
  return { actorRef: row.actorRef, issuer: row.issuer, subject: row.subject };
}

export async function seedPair(prisma, runId) {
  const suffix = `${runId}-${randomBytes(2).toString("hex")}`;
  const actors = {
    a: {
      actorRef: `moc:actor:g5a-a-${suffix}`,
      profileId: `profile-g5a-a-${suffix}`,
      subject: `did:privy:g5a-a-${suffix}`,
      artisticName: `G5A Artist A ${suffix}`,
    },
    b: {
      actorRef: `moc:actor:g5a-b-${suffix}`,
      profileId: `profile-g5a-b-${suffix}`,
      subject: `did:privy:g5a-b-${suffix}`,
      artisticName: `G5A Artist B ${suffix}`,
    },
  };

  const tokens = {};
  for (const key of ["a", "b"]) {
    const x = actors[key];
    const token = randomBytes(32).toString("base64url");
    tokens[key] = token;
    await prisma.actor.create({ data: { actorRef: x.actorRef } });
    await prisma.artistProfile.create({
      data: {
        id: x.profileId,
        actorRef: x.actorRef,
        artisticName: x.artisticName,
      },
    });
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
    actors,
    tokenFingerprints: { a: fpToken(tokens.a), b: fpToken(tokens.b) },
    tokens,
  };
}

export async function cleanupFixtures(prisma, inventory) {
  const report = {
    sessionsRevoked: 0,
    bindingsDeleted: 0,
    profilesDeleted: 0,
    actorsDeleted: 0,
  };
  if (!inventory?.actors) return report;

  for (const key of ["a", "b"]) {
    const x = inventory.actors[key];
    if (!x) continue;
    const revoked = await prisma.actorSession.updateMany({
      where: { actorRef: x.actorRef, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    report.sessionsRevoked += revoked.count;
    await prisma.actorSession.deleteMany({ where: { actorRef: x.actorRef } });
    const bindings = await prisma.identityBinding.deleteMany({
      where: { actorRef: x.actorRef },
    });
    report.bindingsDeleted += bindings.count;
    const profiles = await prisma.artistProfile.deleteMany({
      where: { id: x.profileId },
    });
    report.profilesDeleted += profiles.count;
    const actors = await prisma.actor.deleteMany({
      where: { actorRef: x.actorRef },
    });
    report.actorsDeleted += actors.count;
  }
  return report;
}

export function startEchoServer() {
  const server = http.createServer((req, res) => {
    const cookieHeader = req.headers.cookie || "";
    const parts = cookieHeader.split(";").map((s) => s.trim()).filter(Boolean);
    const map = {};
    for (const p of parts) {
      const i = p.indexOf("=");
      if (i <= 0) continue;
      map[p.slice(0, i)] = p.slice(i + 1);
    }
    const token = map[COOKIE] || null;
    const body = JSON.stringify({
      ok: true,
      path: req.url,
      cookieNames: Object.keys(map).sort(),
      hasSession: Boolean(token),
      sessionFp: token ? fpToken(token) : null,
    });
    res.writeHead(200, {
      "content-type": "application/json",
      "cache-control": "no-store",
    });
    res.end(body);
  });
  return new Promise((resolve) => {
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      resolve({
        server,
        port,
        origin: `http://127.0.0.1:${port}`,
      });
    });
  });
}

async function cdpSend(ws, id, method, params = {}) {
  return new Promise((resolve, reject) => {
    const onMessage = (raw) => {
      let msg;
      try {
        msg = JSON.parse(String(raw));
      } catch (e) {
        return;
      }
      if (msg.id !== id) return;
      ws.off("message", onMessage);
      if (msg.error) reject(new Error(JSON.stringify(msg.error)));
      else resolve(msg.result);
    };
    ws.on("message", onMessage);
    ws.send(JSON.stringify({ id, method, params }));
  });
}

async function waitForJson(url, attempts = 40) {
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return res.json();
    } catch {
      /* retry */
    }
    await sleep(100);
  }
  throw new Error(`CDP_ENDPOINT_TIMEOUT:${url}`);
}

export async function withChromeContext(label, fn) {
  if (!CHROME_BIN) throw new Error("CHROME_NOT_FOUND");
  const userData = fs.mkdtempSync(`/tmp/moc-g5a-chrome-${label}-`);
  const portFile = `${userData}/devtools-port`;
  // Pick a free port via ephemeral listen then release.
  const probe = http.createServer();
  const debugPort = await new Promise((resolve) => {
    probe.listen(0, "127.0.0.1", () => {
      const { port } = probe.address();
      probe.close(() => resolve(port));
    });
  });

  const child = spawn(
    CHROME_BIN,
    [
      "--headless=new",
      "--disable-gpu",
      "--no-first-run",
      "--no-default-browser-check",
      `--user-data-dir=${userData}`,
      `--remote-debugging-port=${debugPort}`,
      "--remote-allow-origins=*",
      "about:blank",
    ],
    { stdio: ["ignore", "ignore", "ignore"] },
  );

  let ws;
  try {
    // Page target required for Network/Page domains (browser WS from /json/version is insufficient).
    let pageTarget;
    for (let i = 0; i < 40; i++) {
      const list = await waitForJson(`http://127.0.0.1:${debugPort}/json/list`);
      pageTarget = (list || []).find(
        (t) => t.type === "page" && t.webSocketDebuggerUrl,
      );
      if (pageTarget) break;
      await sleep(100);
    }
    if (!pageTarget?.webSocketDebuggerUrl) throw new Error("NO_PAGE_TARGET");
    ws = new WebSocket(pageTarget.webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      ws.once("open", resolve);
      ws.once("error", reject);
    });

    let nextId = 1;
    const send = (method, params) => cdpSend(ws, nextId++, method, params);

    await send("Network.enable");
    await send("Page.enable");

    const api = {
      label,
      debugPort,
      async setSessionCookie(token, originUrl) {
        const u = new URL(originUrl);
        await send("Network.setCookie", {
          name: COOKIE,
          value: token,
          domain: u.hostname,
          path: "/",
          httpOnly: true,
          secure: false,
          sameSite: "Lax",
        });
      },
      async navigateCollect(url) {
        await send("Page.navigate", { url });
        await sleep(250);
        const result = await send("Runtime.evaluate", {
          expression: `fetch(${JSON.stringify(url)}, { credentials: 'include' }).then(r => r.text())`,
          awaitPromise: true,
          returnByValue: true,
        });
        const text = result?.result?.value;
        if (typeof text !== "string") throw new Error("NAV_COLLECT_EMPTY");
        return JSON.parse(text);
      },
      /**
       * Same-origin fetch with credentials; returns HTTP status + JSON body.
       * Used by G5-A1 against real MOC routes (not the local echo server).
       */
      async fetchJson(url, opts = {}) {
        const method = opts.method || "GET";
        const body = opts.body === undefined ? null : opts.body;
        await send("Page.navigate", { url: new URL("/", url).origin + "/" });
        await sleep(150);
        const result = await send("Runtime.evaluate", {
          expression: `(async () => {
            const init = {
              method: ${JSON.stringify(method)},
              credentials: 'include',
              headers: { 'accept': 'application/json' },
            };
            const body = ${JSON.stringify(body)};
            if (body != null) {
              init.headers['content-type'] = 'application/json';
              init.body = typeof body === 'string' ? body : JSON.stringify(body);
            }
            const res = await fetch(${JSON.stringify(url)}, init);
            const text = await res.text();
            let json = null;
            try { json = JSON.parse(text); } catch (_) { json = { raw: text.slice(0, 200) }; }
            return { status: res.status, json };
          })()`,
          awaitPromise: true,
          returnByValue: true,
        });
        const value = result?.result?.value;
        if (!value || typeof value.status !== "number") {
          throw new Error("FETCH_JSON_EMPTY");
        }
        return value;
      },
      async listCookieNames(url) {
        const u = new URL(url);
        const all = await send("Network.getCookies", { urls: [url] });
        return (all.cookies || [])
          .filter((c) => c.domain.includes(u.hostname))
          .map((c) => c.name)
          .sort();
      },
      /** Navigate and wait until document ready (or timeout). */
      async navigate(url, waitMs = 400) {
        await send("Page.navigate", { url });
        await sleep(waitMs);
        await send("Runtime.evaluate", {
          expression:
            "new Promise((r)=>{ if(document.readyState==='complete') r(true); else window.addEventListener('load',()=>r(true),{once:true}); })",
          awaitPromise: true,
        });
      },
      /** Poll until predicate expression returns a truthy JSON value. */
      async waitForEval(expression, { timeoutMs = 15000, intervalMs = 250 } = {}) {
        const started = Date.now();
        while (Date.now() - started < timeoutMs) {
          const result = await send("Runtime.evaluate", {
            expression,
            awaitPromise: true,
            returnByValue: true,
          });
          const value = result?.result?.value;
          if (value) return value;
          await sleep(intervalMs);
        }
        throw new Error(`WAIT_FOR_EVAL_TIMEOUT:${expression.slice(0, 80)}`);
      },
      /**
       * Snapshot Studio harness / catalog DOM (no cookies/tokens).
       * opts.expectTitle — keep polling until this title appears (or denied/error).
       */
      async snapshotStudioHarness(opts = {}) {
        const expectTitle = opts.expectTitle || null;
        const timeoutMs = opts.timeoutMs || 20000;
        return this.waitForEval(
          `(() => {
          const denied = document.querySelector('[data-testid="studio-harness-denied"]');
          if (denied) {
            return {
              state: 'denied',
              deniedText: (denied.textContent || '').trim().slice(0, 200),
              actorRef: null,
              runId: null,
              profileId: null,
              releases: [],
              titles: [],
              hasCleaver: /cleaver/i.test(document.body?.innerText || ''),
              error: null,
            };
          }
          const loading = document.querySelector('[data-testid="studio-music-loading"]');
          const actor = document.querySelector('[data-testid="studio-harness-actor"]');
          const profile = document.querySelector('[data-testid="studio-harness-profile"]');
          if (!actor) return null;
          if (profile && profile.getAttribute('data-profile-loading') === '1') return null;
          if (loading) return null;
          const err = document.querySelector('[data-testid="studio-music-error"]');
          const empty = document.querySelector('[data-testid="studio-music-empty"]');
          const items = [...document.querySelectorAll('[data-testid="studio-release-item"]')].map((el) => ({
            id: el.getAttribute('data-release-id'),
            title: (el.querySelector('[data-testid="studio-release-title"]')?.textContent || '').trim(),
          }));
          const snap = {
            state: err ? 'error' : empty ? 'empty' : items.length ? 'list' : 'unknown',
            deniedText: null,
            actorRef: actor.getAttribute('data-actor-ref'),
            runId: actor.getAttribute('data-run-id'),
            profileId: profile?.getAttribute('data-profile-id') || null,
            releases: items,
            titles: items.map((x) => x.title),
            hasCleaver: /cleaver/i.test(document.body?.innerText || ''),
            error: err ? (err.textContent || '').trim().slice(0, 200) : null,
          };
          const expectTitle = ${JSON.stringify(expectTitle)};
          if (expectTitle && snap.state !== 'denied' && snap.state !== 'error') {
            if (!snap.titles.includes(expectTitle)) return null;
          }
          return snap;
        })()`,
          { timeoutMs, intervalMs: 300 }
        );
      },
      async reloadAndSnapshot(url, opts = {}) {
        await send("Page.reload", { ignoreCache: true });
        await sleep(400);
        if (url) await this.navigate(url, 200);
        return this.snapshotStudioHarness(opts);
      },
    };

    return await fn(api);
  } finally {
    try {
      if (ws && ws.readyState === WebSocket.OPEN) ws.close();
    } catch {
      /* ignore */
    }
    try {
      child.kill("SIGKILL");
    } catch {
      /* ignore */
    }
    await sleep(100);
    try {
      fs.rmSync(userData, { recursive: true, force: true });
      if (fs.existsSync(portFile)) fs.unlinkSync(portFile);
    } catch {
      /* ignore */
    }
  }
}
