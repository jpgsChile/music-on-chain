#!/usr/bin/env node
/**
 * G5-B2 recovery cleanup — exact-key R2 delete + run-owned DB rows from a prior manifest.
 * Never prints secrets or presigned URLs.
 * Usage: node scripts/pilot/g5b2-cleanup.mjs /tmp/moc-g5a-runs/<runId>/manifest.json
 */
import fs from "node:fs";
import {
  S3Client,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import {
  assertLocalIdentityDb,
  loadProjectEnv,
  openPrisma,
} from "./g5a-lib.mjs";

function loadR2(env) {
  const accountId = env.R2_ACCOUNT_ID?.trim() ?? "";
  const accessKeyId = env.R2_ACCESS_KEY_ID?.trim() ?? "";
  const secretAccessKey = env.R2_SECRET_ACCESS_KEY?.trim() ?? "";
  const bucket = env.R2_BUCKET?.trim() ?? "";
  const endpoint =
    env.R2_ENDPOINT?.trim() ||
    (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : "");
  const region = env.R2_REGION?.trim() || "auto";
  const missing = [];
  if (!accountId) missing.push("R2_ACCOUNT_ID");
  if (!accessKeyId) missing.push("R2_ACCESS_KEY_ID");
  if (!secretAccessKey) missing.push("R2_SECRET_ACCESS_KEY");
  if (!bucket) missing.push("R2_BUCKET");
  if (!endpoint) missing.push("R2_ENDPOINT");
  if (missing.length) return { ok: false, missing };
  return {
    ok: true,
    config: { accountId, accessKeyId, secretAccessKey, bucket, endpoint, region },
  };
}

async function objectAbsent(client, bucket, key) {
  try {
    await client.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return false;
  } catch (e) {
    const status = e?.$metadata?.httpStatusCode;
    const name = e?.name || "";
    if (name === "NotFound" || name === "NoSuchKey" || status === 404) return true;
    throw e;
  }
}

const manifestPath = process.argv[2];
if (!manifestPath || !fs.existsSync(manifestPath)) {
  console.error(JSON.stringify({ ok: false, error: "MANIFEST_REQUIRED" }));
  process.exit(2);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const env = loadProjectEnv();
const dbUrl = (env.DATABASE_URL || "").replace(/^['"]|['"]$/g, "");
assertLocalIdentityDb(dbUrl);
const r2 = loadR2(env);
if (!r2.ok || r2.config.bucket !== "moc-media-dev") {
  console.error(JSON.stringify({ ok: false, error: "R2_DEV_REQUIRED" }));
  process.exit(2);
}

const client = new S3Client({
  region: r2.config.region,
  endpoint: r2.config.endpoint,
  credentials: {
    accessKeyId: r2.config.accessKeyId,
    secretAccessKey: r2.config.secretAccessKey,
  },
  forcePathStyle: true,
});

const { prisma, pool } = await openPrisma(dbUrl);
const report = {
  r2Deleted: [],
  r2Absent: [],
  r2Residual: [],
  db: {},
};

try {
  const keys = (manifest.assets || [])
    .map((a) => a.storageKey)
    .filter(Boolean);
  for (const key of keys) {
    if (!String(key).startsWith("profiles/")) {
      report.r2Residual.push({ key, reason: "KEY_NOT_PROFILE_PREFIX" });
      continue;
    }
    await client.send(
      new DeleteObjectCommand({ Bucket: r2.config.bucket, Key: key })
    );
    report.r2Deleted.push(key);
    const absent = await objectAbsent(client, r2.config.bucket, key);
    if (absent) report.r2Absent.push(key);
    else report.r2Residual.push({ key, reason: "STILL_PRESENT" });
  }

  const actors = [manifest.pair?.a?.actorRef, manifest.pair?.b?.actorRef].filter(
    Boolean
  );
  const releaseIds = Object.values(manifest.releases || {}).filter(Boolean);
  for (const id of releaseIds) {
    await prisma.musicRelease.deleteMany({ where: { id } });
  }
  for (const actorRef of actors) {
    await prisma.musicRelease.deleteMany({ where: { actorRef } });
    await prisma.musicalWork.deleteMany({ where: { actorRef } });
    await prisma.mediaAsset.deleteMany({ where: { createdByActorRef: actorRef } });
    await prisma.artistProfile.deleteMany({ where: { actorRef } });
    await prisma.actorSession.deleteMany({ where: { actorRef } });
    await prisma.identityBinding.deleteMany({ where: { actorRef } });
    await prisma.actor.deleteMany({ where: { actorRef } });
  }

  report.db.residual = {
    media: await prisma.mediaAsset.count({
      where: { createdByActorRef: { in: actors } },
    }),
    releases: await prisma.musicRelease.count({
      where: { actorRef: { in: actors } },
    }),
    profiles: await prisma.artistProfile.count({
      where: { actorRef: { in: actors } },
    }),
    sessions: await prisma.actorSession.count({
      where: { actorRef: { in: actors } },
    }),
    actors: await prisma.actor.count({ where: { actorRef: { in: actors } } }),
  };

  const ok =
    report.r2Residual.length === 0 &&
    Object.values(report.db.residual).every((n) => n === 0);
  console.log(JSON.stringify({ ok, report }, null, 2));
  process.exit(ok ? 0 : 2);
} finally {
  await prisma.$disconnect();
  await pool.end();
}
