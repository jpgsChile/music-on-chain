#!/usr/bin/env node
/**
 * DEV-only: seed Actor/ArtistProfile/session for /pilot/media-upload browser proof.
 * Writes .env.local.harness-session (gitignored via .env*.local). Never prints the token.
 */
import fs from "node:fs";
import { createHash, randomBytes } from "node:crypto";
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

const suffix = randomBytes(3).toString("hex");
const actorRef = `actor_cors_browser_${suffix}`;
const profileId = `profile_cors_browser_${suffix}`;
const subject = `did:privy:cors-browser-${suffix}`;
const token = randomBytes(32).toString("base64url");
const tokenHash = createHash("sha256").update(token).digest("hex");
const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

await prisma.actor.create({ data: { actorRef } });
await prisma.artistProfile.create({
  data: { id: profileId, actorRef, artisticName: "CORS Browser Probe" },
});
await prisma.identityBinding.create({
  data: { issuer: "privy", subject, actorRef, status: "VIGENTE" },
});
await prisma.actorSession.create({
  data: {
    tokenHash,
    actorRef,
    issuer: "privy",
    subject,
    expiresAt,
  },
});

fs.writeFileSync(
  ".env.local.harness-session",
  [
    "# ephemeral — do not commit",
    `HARNESS_PROFILE_ID=${profileId}`,
    `HARNESS_ACTOR_REF=${actorRef}`,
    `HARNESS_SESSION_TOKEN=${token}`,
    "",
  ].join("\n"),
  { mode: 0o600 },
);

console.log(
  JSON.stringify({
    profileId,
    actorRef,
    sessionFile: ".env.local.harness-session",
    tokenLen: token.length,
  }),
);

await prisma.$disconnect();
await pool.end();
