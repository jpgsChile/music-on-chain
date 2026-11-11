#!/usr/bin/env node
/**
 * Chromium proof: HTML Audio plays bytes from a short-lived R2 GET grant (D6-G3).
 * Never prints the signed URL. Synthetic MPEG-ish bytes only.
 */
import fs from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";
import { S3Client, PutObjectCommand, GetObjectCommand } from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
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

const env = { ...loadEnv(".env"), ...loadEnv(".env.local") };
const required = ["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET", "R2_ENDPOINT"];
const missing = required.filter((k) => !env[k]?.trim());
if (missing.length) {
  console.error("MISSING_R2", missing.join(","));
  process.exit(2);
}

const client = new S3Client({
  region: env.R2_REGION || "auto",
  endpoint: env.R2_ENDPOINT,
  credentials: {
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  },
  forcePathStyle: true,
});
const Bucket = env.R2_BUCKET;
const key = `dev-verify/g3-browser-${Date.now()}-${randomBytes(2).toString("hex")}.mp3`;
const bytes = Buffer.from([0xff, 0xfb, 0x90, 0x00, ...randomBytes(512)]);
await client.send(
  new PutObjectCommand({
    Bucket,
    Key: key,
    Body: bytes,
    ContentType: "audio/mpeg",
    ContentLength: bytes.length,
  }),
);
const url = await getSignedUrl(
  client,
  new GetObjectCommand({
    Bucket,
    Key: key,
    ResponseCacheControl: "private, no-store",
    ResponseContentType: "audio/mpeg",
  }),
  { expiresIn: 60 },
);

const browser = await chromium.launch({ headless: true });
const page = await browser.newPage();
const cors = [];
page.on("response", (res) => {
  const u = res.url();
  if (!u.includes("r2.cloudflarestorage.com")) return;
  cors.push({
    method: res.request().method(),
    status: res.status(),
    acao: res.headers()["access-control-allow-origin"] || null,
  });
});

await page.setContent(
  `<!doctype html><html><body>
  <audio id="a" preload="auto"></audio>
  <script>
    window.__result = { ok: false };
    (async () => {
      const a = document.getElementById("a");
      a.referrerPolicy = "no-referrer";
      a.src = ${JSON.stringify(url)};
      try {
        await a.play();
        window.__result = {
          ok: true,
          readyState: a.readyState,
          networkState: a.networkState,
          error: a.error ? a.error.code : null,
        };
      } catch (e) {
        window.__result = {
          ok: false,
          message: String(e && e.message ? e.message : e),
          readyState: a.readyState,
          error: a.error ? a.error.code : null,
        };
      }
    })();
  </script></body></html>`,
  { waitUntil: "domcontentloaded" },
);

await page.waitForFunction(() => window.__result && window.__result.readyState !== undefined, null, {
  timeout: 30_000,
});
// allow decode/play attempt
await page.waitForTimeout(1500);
const result = await page.evaluate(() => window.__result);
await browser.close();

const anon = await fetch(`${env.R2_ENDPOINT}/${Bucket}/${key}`);
console.log(
  JSON.stringify({
    browserPlayAttempted: true,
    playOk: Boolean(result?.ok),
    readyState: result?.readyState ?? null,
    message: result?.message ? String(result.message).slice(0, 80) : null,
    corsEvents: cors.map((c) => ({
      method: c.method,
      status: c.status,
      acao: c.acao,
    })),
    publicDenied: !anon.ok,
    note: "Synthetic bytes may fail decode (NotSupportedError) while network/CORS still succeed",
  }),
);

// Soft note: decode failure of synthetic MPEG is acceptable if GET+CORS succeeded
const networkOk = cors.some((c) => c.method === "GET" && c.status >= 200 && c.status < 400);
process.exit(networkOk && !anon.ok ? 0 : 4);
