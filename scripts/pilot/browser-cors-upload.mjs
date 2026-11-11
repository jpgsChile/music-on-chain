#!/usr/bin/env node
/**
 * Real Chromium proof of /pilot/media-upload → R2 presigned PUT (CORS) → complete.
 * Uses ephemeral Playwright. Never prints session token or signed URLs.
 */
import fs from "node:fs";
import { createHash } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { chromium } from "playwright";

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

const env = {
  ...loadEnv(".env"),
  ...loadEnv(".env.local"),
  ...loadEnv(".env.local.harness-session"),
};
const profileId = env.HARNESS_PROFILE_ID;
const token = env.HARNESS_SESSION_TOKEN;
const dbUrl = (env.DATABASE_URL || "").replace(/^['"]|['"]$/g, "");
if (!profileId || !token) {
  console.error("MISSING_HARNESS_SESSION");
  process.exit(2);
}
if (!/127\.0\.0\.1|localhost/.test(dbUrl)) {
  console.error("REFUSED_NON_LOCAL_DB");
  process.exit(2);
}

const syntheticPath = "/tmp/moc-cors-synthetic-cover.png";
const bytes = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==",
  "base64",
);
fs.writeFileSync(syntheticPath, bytes);
const expectedSha = createHash("sha256").update(bytes).digest("hex");

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext();
await context.addCookies([
  {
    name: "moc_actor_session",
    value: token,
    domain: "localhost",
    path: "/",
    httpOnly: true,
    sameSite: "Lax",
  },
]);
const page = await context.newPage();

const corsEvents = [];
page.on("response", async (res) => {
  try {
    const req = res.request();
    const url = req.url();
    if (!url.includes("r2.cloudflarestorage.com")) return;
    const method = req.method();
    if (method !== "OPTIONS" && method !== "PUT") return;
    corsEvents.push({
      method,
      status: res.status(),
      acao: res.headers()["access-control-allow-origin"] || null,
      host: new URL(url).host,
      // never store query/signature
    });
  } catch {
    /* ignore */
  }
});

// Origin must be http://localhost:3000 to match R2 DEV CORS (not 127.0.0.1).
await page.goto("http://localhost:3000/pilot/media-upload", {
  waitUntil: "domcontentloaded",
  timeout: 60_000,
});
const title = await page.title();
const blocked = await page.locator("text=no está habilitado").count();
const disabledEn = await page.locator("text=not enabled").count();
if (blocked || disabledEn) {
  console.log(JSON.stringify({ ok: false, error: "HARNESS_DISABLED", title }));
  await browser.close();
  process.exit(3);
}

await page.fill("#profileId", profileId);
await page.setInputFiles("#file", syntheticPath);
await page.click("#run");
await page.waitForFunction(
  () => {
    const t = document.getElementById("status")?.textContent || "";
    return t.includes("READY") || t.includes("MEDIA_") || t.includes("Error") || t.includes("Failed");
  },
  null,
  { timeout: 90_000 },
);
const statusText = (await page.locator("#status").textContent()) || "";
let parsed = null;
try {
  parsed = JSON.parse(statusText);
} catch {
  parsed = { raw: statusText.slice(0, 200) };
}

await browser.close();

const pool = new pg.Pool({ connectionString: dbUrl, max: 2 });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
let row = null;
if (parsed?.mediaAssetId) {
  row = await prisma.mediaAsset.findUnique({ where: { id: parsed.mediaAssetId } });
}
const publicDenied =
  row?.storageKey && env.R2_ENDPOINT && env.R2_BUCKET
    ? !(
        await fetch(`${env.R2_ENDPOINT}/${env.R2_BUCKET}/${row.storageKey}`, {
          method: "GET",
        })
      ).ok
    : null;

console.log(
  JSON.stringify({
    ok: parsed?.uploadStatus === "READY" && row?.uploadStatus === "READY",
    harnessTitle: title,
    uploadStatus: parsed?.uploadStatus || null,
    mediaAssetId: parsed?.mediaAssetId || null,
    shaPrefix: parsed?.verifiedSha256 || null,
    dbStatus: row?.uploadStatus || null,
    dbShaMatch: row?.verifiedSha256 === expectedSha,
    artistProfileIdMatch: row?.artistProfileId === profileId,
    publicDenied,
    corsEvents,
    expectedShaPrefix: expectedSha.slice(0, 12) + "…",
  }),
);

await prisma.$disconnect();
await pool.end();
process.exit(parsed?.uploadStatus === "READY" && row?.uploadStatus === "READY" ? 0 : 4);
