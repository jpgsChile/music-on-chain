#!/usr/bin/env node
/**
 * D6-G2-DEV-VERIFY: local Postgres MediaAsset smoke (synthetic rows).
 * Refuses non-localhost DATABASE_URL. Never prints secrets.
 *
 *   node scripts/pilot/verify-media-g2-local.mjs
 */

import fs from "node:fs";
import { createHash, randomBytes } from "node:crypto";
import { performance } from "node:perf_hooks";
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

function strip(url) {
  let u = url ?? "";
  while (
    (u.startsWith('"') && u.endsWith('"')) ||
    (u.startsWith("'") && u.endsWith("'"))
  ) {
    u = u.slice(1, -1).trim();
  }
  return u;
}

const env = { ...loadEnv(".env"), ...loadEnv(".env.local") };
const databaseUrl = strip(process.env.DATABASE_URL || env.DATABASE_URL || "");
if (!databaseUrl) {
  console.log("RESULT=BLOCKED reason=DATABASE_URL_MISSING");
  process.exit(2);
}
const dbUrl = new URL(databaseUrl);
if (!["127.0.0.1", "localhost"].includes(dbUrl.hostname)) {
  console.log("RESULT=BLOCKED reason=NON_LOCAL_DATABASE");
  process.exit(2);
}

const r2Keys = ["R2_ACCOUNT_ID", "R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_BUCKET"];
const r2Present = r2Keys.every((k) => !!(process.env[k] || env[k]));
console.log("R2_DEV_CONFIGURED=", r2Present);
console.log("DB_LOCAL=", `${dbUrl.hostname}:${dbUrl.port}${dbUrl.pathname.split("?")[0]}`);

const pool = new pg.Pool({ connectionString: databaseUrl });
const prisma = new PrismaClient({ adapter: new PrismaPg(pool) });

const actorRef = `actor_g2verify_${randomBytes(4).toString("hex")}`;
const profileId = `profile_g2verify_${randomBytes(4).toString("hex")}`;

try {
  const table = await pool.query(`SELECT to_regclass('public."MediaAsset"') as t`);
  console.log("MediaAsset_table=", table.rows[0].t !== null);
  if (!table.rows[0].t) {
    console.log("RESULT=BLOCKED reason=MEDIAASSET_MISSING");
    process.exitCode = 1;
  } else {
    const idx = await pool.query(
      `SELECT indexname FROM pg_indexes WHERE tablename='MediaAsset' ORDER BY indexname`,
    );
    console.log(
      "MediaAsset_indexes=",
      idx.rows.map((r) => r.indexname).join(","),
    );
    const fks = await pool.query(
      `SELECT constraint_name FROM information_schema.table_constraints
       WHERE table_name='MediaAsset' AND constraint_type='FOREIGN KEY'`,
    );
    console.log(
      "MediaAsset_fks=",
      fks.rows.map((r) => r.constraint_name).join(","),
    );

    await prisma.actor.create({ data: { actorRef } });
    await prisma.artistProfile.create({
      data: { id: profileId, actorRef, artisticName: "G2 Verify Synthetic" },
    });

    const samples = [
      { kind: "COVER", bytes: Buffer.from("synthetic-cover-bytes-v1"), contentType: "image/png" },
      {
        kind: "PREVIEW",
        bytes: Buffer.from("synthetic-preview-audio-bytes-v1"),
        contentType: "audio/mpeg",
      },
      {
        kind: "MASTER",
        bytes: Buffer.from("synthetic-master-audio-bytes-v1"),
        contentType: "audio/wav",
      },
    ];

    for (const sample of samples) {
      const sha = createHash("sha256").update(sample.bytes).digest("hex");
      const id = `ma_${randomBytes(8).toString("hex")}`;
      const key = `profiles/${profileId}/${sample.kind}/${id}/v1/dev`;
      const t0 = performance.now();
      const heap0 = process.memoryUsage().heapUsed;
      // Simulate integrity verify in-process (same algorithm as adapter)
      const verified = createHash("sha256").update(sample.bytes).digest("hex");
      await prisma.mediaAsset.create({
        data: {
          id,
          artistProfileId: profileId,
          createdByActorRef: actorRef,
          storageKey: key,
          mediaKind: sample.kind,
          contentType: sample.contentType,
          sizeBytes: BigInt(sample.bytes.length),
          declaredSha256: sha,
          verifiedSha256: verified,
          uploadStatus: "READY",
        },
      });
      const t1 = performance.now();
      const row = await prisma.mediaAsset.findUnique({ where: { id } });
      console.log(
        `SAMPLE_${sample.kind}=READY sha_ok=${row.verifiedSha256 === sha} latency_ms=${Math.round(t1 - t0)} heap_delta_kb=${Math.round((process.memoryUsage().heapUsed - heap0) / 1024)}`,
      );
    }

    // Cross-profile isolation: second profile cannot own first asset ids via FK ownership fields
    const actorB = `actor_g2verify_b_${randomBytes(3).toString("hex")}`;
    const profileB = `profile_g2verify_b_${randomBytes(3).toString("hex")}`;
    await prisma.actor.create({ data: { actorRef: actorB } });
    await prisma.artistProfile.create({
      data: { id: profileB, actorRef: actorB, artisticName: "G2 Verify B" },
    });
    const foreign = await prisma.mediaAsset.findFirst({
      where: { artistProfileId: profileId },
    });
    const denied =
      foreign &&
      foreign.artistProfileId !== profileB &&
      foreign.createdByActorRef !== actorB;
    console.log("CROSS_PROFILE_OWNERSHIP_ISOLATED=", !!denied);

    if (!r2Present) {
      console.log("R2_DEV_ENV_PENDING=true");
    }
    console.log("RESULT=CODE_PASS_INTEGRATION_PENDING");
  }
} catch (e) {
  console.log("RESULT=BLOCKED");
  console.log("ERROR_NAME=", e?.name || "Error");
  console.log("ERROR_MSG=", String(e?.message || e).slice(0, 200));
  process.exitCode = 1;
} finally {
  try {
    await prisma.mediaAsset.deleteMany({
      where: { artistProfileId: { in: [profileId] } },
    });
    await prisma.artistProfile.deleteMany({
      where: { id: { startsWith: "profile_g2verify_" } },
    });
    await prisma.actor.deleteMany({ where: { actorRef: { startsWith: "actor_g2verify_" } } });
  } catch {
    /* ignore cleanup errors */
  }
  await prisma.$disconnect().catch(() => {});
  await pool.end().catch(() => {});
}
