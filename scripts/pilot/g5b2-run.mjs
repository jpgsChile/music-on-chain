#!/usr/bin/env node
/**
 * G5-B2 — dual-artist private R2 media (G5-06/07/08/09).
 * Authorization: MOC_PILOT_002C_D6_G5_B2_IMPLEMENTATION_AUTHORIZED
 * Node-side presigned PUT only. No browser/CORS (G5-10 excluded).
 * Never prints secrets, cookies, tokens, or full presigned URLs.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import {
  S3Client,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import {
  assertLocalIdentityDb,
  COOKIE,
  fpToken,
  hashSessionToken,
  loadProjectEnv,
  openPrisma,
} from "./g5a-lib.mjs";

const APP_ORIGIN = (process.env.MOC_G5B2_ORIGIN || "http://127.0.0.1:3000").replace(
  /\/$/,
  ""
);

function fail(code, detail) {
  console.error(
    JSON.stringify({
      ok: false,
      marker: "MOC_PILOT_002C_D6_G5_B2_BLOCKED",
      code,
      detail,
    })
  );
  process.exit(2);
}

function readActivationConstant() {
  const src = fs.readFileSync("lib/domain/release/publishActivation.ts", "utf8");
  const m = src.match(/HTTP_PUBLISH_DEV_ACTIVATION:\s*boolean\s*=\s*(true|false)/);
  return m ? m[1] === "true" : null;
}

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

function sha256(buf) {
  return createHash("sha256").update(buf).digest("hex");
}

function keyFp(key) {
  return createHash("sha256").update(key).digest("hex").slice(0, 12);
}

function cookieHeader(token) {
  return `${COOKIE}=${token}`;
}

async function httpJson(pathname, { method = "GET", token = null, body = undefined } = {}) {
  const headers = { accept: "application/json" };
  if (token) headers.cookie = cookieHeader(token);
  if (body !== undefined) headers["content-type"] = "application/json";
  const res = await fetch(`${APP_ORIGIN}${pathname}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  const cacheControl = res.headers.get("cache-control");
  return { status: res.status, json, cacheControl };
}

function hasPresignedLeak(json) {
  const s = JSON.stringify(json ?? {});
  return /X-Amz-Signature|X-Amz-Credential|presigned/i.test(s);
}

async function streamSha256(body) {
  const hash = createHash("sha256");
  let size = 0;
  for await (const chunk of body) {
    const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
    hash.update(buf);
    size += buf.length;
  }
  return { sha256Hex: hash.digest("hex"), sizeBytes: size };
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

async function seedPair(prisma, runId) {
  const suffix = `${runId}-${randomBytes(2).toString("hex")}`;
  const pair = {
    a: {
      actorRef: `moc:actor:g5b2-a-${suffix}`,
      subject: `did:privy:g5b2-a-${suffix}`,
      artisticName: `G5B2 Studio A ${suffix}`,
    },
    b: {
      actorRef: `moc:actor:g5b2-b-${suffix}`,
      subject: `did:privy:g5b2-b-${suffix}`,
      artisticName: `G5B2 Studio B ${suffix}`,
    },
  };
  const tokens = {};
  const sessions = {};
  for (const key of ["a", "b"]) {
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
    const session = await prisma.actorSession.create({
      data: {
        tokenHash: hashSessionToken(token),
        actorRef: x.actorRef,
        issuer: "privy",
        subject: x.subject,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000),
      },
    });
    sessions[key] = { id: session.id };
  }
  return {
    runId,
    suffix,
    pair,
    tokens,
    sessions,
    tokenFingerprints: { a: fpToken(tokens.a), b: fpToken(tokens.b) },
    profiles: {},
    assets: [],
    releases: {},
    works: {},
  };
}

async function uploadAsset({
  prisma,
  s3,
  bucket,
  token,
  profileId,
  actorRef,
  kind,
  bytes,
  contentType,
  idempotencyKey,
  inventory,
}) {
  const declared = sha256(bytes);
  const intent = await httpJson("/api/media/upload/intent", {
    method: "POST",
    token,
    body: {
      artistProfileId: profileId,
      mediaKind: kind,
      contentType,
      sizeBytes: bytes.length,
      sha256Hex: declared,
      idempotencyKey,
    },
  });
  if (intent.status !== 200 || !intent.json?.ok || !intent.json?.mediaAssetId) {
    return {
      ok: false,
      phase: "intent",
      status: intent.status,
      error: intent.json?.error ?? null,
    };
  }

  const mediaAssetId = intent.json.mediaAssetId;
  const rowPending = await prisma.mediaAsset.findUnique({
    where: { id: mediaAssetId },
  });
  const storageKey = rowPending?.storageKey || intent.json?.grant?.objectKey;
  if (!storageKey || !String(storageKey).startsWith(`profiles/${profileId}/`)) {
    return { ok: false, phase: "key", error: "STORAGE_KEY_INVALID" };
  }

  const assetRec = {
    id: mediaAssetId,
    kind,
    profileId,
    actorRef,
    storageKey,
    storageKeyFp: keyFp(storageKey),
    declaredSha256: declared,
    verifiedSha256: null,
    uploadStatus: rowPending?.uploadStatus ?? "PENDING",
    objectCreated: false,
    completed: false,
    cleanupStatus: "pending",
  };
  inventory.assets.push(assetRec);

  const transport = intent.json.grant?.transport;
  if (transport?.mode !== "presigned_put" || !transport.url) {
    return { ok: false, phase: "grant", error: "NO_PRESIGNED_PUT" };
  }

  const putRes = await fetch(transport.url, {
    method: "PUT",
    headers: transport.headers || {},
    body: bytes,
  });
  assetRec.objectCreated = putRes.ok;
  if (!putRes.ok) {
    return { ok: false, phase: "put", status: putRes.status };
  }

  const complete = await httpJson("/api/media/upload/complete", {
    method: "POST",
    token,
    body: { artistProfileId: profileId, mediaAssetId },
  });
  if (complete.status !== 200 || complete.json?.uploadStatus !== "READY") {
    return {
      ok: false,
      phase: "complete",
      status: complete.status,
      error: complete.json?.error ?? null,
    };
  }

  const row = await prisma.mediaAsset.findUniqueOrThrow({
    where: { id: mediaAssetId },
  });
  assetRec.uploadStatus = row.uploadStatus;
  assetRec.verifiedSha256 = row.verifiedSha256;
  assetRec.completed = row.uploadStatus === "READY";

  // Authorized integrity re-read (DEV allowlist GetObject)
  const got = await s3.send(
    new GetObjectCommand({ Bucket: bucket, Key: storageKey })
  );
  const hashed = await streamSha256(got.Body);
  const integrityOk =
    hashed.sha256Hex === declared &&
    row.verifiedSha256 === declared &&
    row.artistProfileId === profileId &&
    row.createdByActorRef === actorRef &&
    row.mediaKind === kind;

  return {
    ok: integrityOk && assetRec.completed,
    mediaAssetId,
    storageKey,
    storageKeyFp: assetRec.storageKeyFp,
    declaredSha256: declared,
    verifiedSha256: row.verifiedSha256,
    hashedSha256: hashed.sha256Hex,
    sizeBytes: hashed.sizeBytes,
    uploadStatus: row.uploadStatus,
    artistProfileId: row.artistProfileId,
  };
}

async function cleanupRun({ prisma, s3, bucket, inventory }) {
  const report = {
    r2Deleted: 0,
    r2AbsentVerified: 0,
    r2Residual: [],
    releasesDeleted: 0,
    worksDeleted: 0,
    mediaDeleted: 0,
    profilesDeleted: 0,
    sessionsDeleted: 0,
    bindingsDeleted: 0,
    actorsDeleted: 0,
  };

  const keys = [
    ...new Set(inventory.assets.map((a) => a.storageKey).filter(Boolean)),
  ];
  for (const key of keys) {
    if (!String(key).startsWith("profiles/")) {
      report.r2Residual.push({ keyFp: keyFp(key), reason: "REFUSED_NON_PROFILE_KEY" });
      continue;
    }
    try {
      await s3.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
      report.r2Deleted += 1;
      const absent = await objectAbsent(s3, bucket, key);
      if (absent) {
        report.r2AbsentVerified += 1;
        const rec = inventory.assets.find((a) => a.storageKey === key);
        if (rec) rec.cleanupStatus = "r2_absent";
      } else {
        report.r2Residual.push({ keyFp: keyFp(key), reason: "STILL_PRESENT" });
        const rec = inventory.assets.find((a) => a.storageKey === key);
        if (rec) rec.cleanupStatus = "r2_residual";
      }
    } catch (e) {
      report.r2Residual.push({
        keyFp: keyFp(key),
        reason: String(e?.name || e),
      });
    }
  }

  const actors = [inventory.pair.a.actorRef, inventory.pair.b.actorRef];
  for (const id of Object.values(inventory.releases || {}).filter(Boolean)) {
    report.releasesDeleted += (
      await prisma.musicRelease.deleteMany({ where: { id } })
    ).count;
  }
  for (const actorRef of actors) {
    report.releasesDeleted += (
      await prisma.musicRelease.deleteMany({ where: { actorRef } })
    ).count;
    report.worksDeleted += (
      await prisma.musicalWork.deleteMany({ where: { actorRef } })
    ).count;
    report.mediaDeleted += (
      await prisma.mediaAsset.deleteMany({ where: { createdByActorRef: actorRef } })
    ).count;
    report.profilesDeleted += (
      await prisma.artistProfile.deleteMany({ where: { actorRef } })
    ).count;
    await prisma.actorSession.updateMany({
      where: { actorRef, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    report.sessionsDeleted += (
      await prisma.actorSession.deleteMany({ where: { actorRef } })
    ).count;
    report.bindingsDeleted += (
      await prisma.identityBinding.deleteMany({ where: { actorRef } })
    ).count;
    report.actorsDeleted += (
      await prisma.actor.deleteMany({ where: { actorRef } })
    ).count;
  }

  const residual = {
    media: await prisma.mediaAsset.count({
      where: { createdByActorRef: { in: actors } },
    }),
    releases: await prisma.musicRelease.count({
      where: { actorRef: { in: actors } },
    }),
    works: await prisma.musicalWork.count({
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

  return { report, residual };
}

// ——— main ———
const runId = `g5b2-${Date.now()}-${randomBytes(3).toString("hex")}`;
const runDir = path.join("/tmp/moc-g5a-runs", runId);
fs.mkdirSync(runDir, { recursive: true, mode: 0o700 });

const env = loadProjectEnv();
const dbUrl = (env.DATABASE_URL || "").replace(/^['"]|['"]$/g, "");
if (!dbUrl) fail("MISSING_DATABASE_URL");
let dbTarget;
try {
  dbTarget = assertLocalIdentityDb(dbUrl);
} catch (e) {
  fail("DB_GUARD", String(e.message || e));
}
if (readActivationConstant() !== false) fail("HTTP_PUBLISH_NOT_FALSE");

const r2Loaded = loadR2(env);
if (!r2Loaded.ok) fail("R2_NOT_CONFIGURED", r2Loaded.missing);
const r2 = r2Loaded.config;
if (r2.bucket !== "moc-media-dev") fail("R2_NOT_DEV_BUCKET", r2.bucket);
const endpointHost = new URL(r2.endpoint).hostname;
if (!endpointHost.endsWith(".r2.cloudflarestorage.com")) {
  fail("R2_ENDPOINT_NOT_R2", endpointHost);
}
const failClosed = loadR2({});
if (failClosed.ok || !(failClosed.missing?.length >= 1)) {
  fail("R2_FAILCLOSED_BROKEN");
}

const probe = await fetch(`${APP_ORIGIN}/api/releases`);
if (probe.status !== 400) {
  fail("APP_ORIGIN_UNREACHABLE", { status: probe.status, APP_ORIGIN });
}

const s3 = new S3Client({
  region: r2.region,
  endpoint: r2.endpoint,
  credentials: {
    accessKeyId: r2.accessKeyId,
    secretAccessKey: r2.secretAccessKey,
  },
  forcePathStyle: true,
});
try {
  await s3.send(new HeadObjectCommand({ Bucket: r2.bucket, Key: "__moc_g5b2_probe_absent__" }));
} catch (e) {
  const status = e?.$metadata?.httpStatusCode;
  if (!(e?.name === "NotFound" || e?.name === "NoSuchKey" || status === 404)) {
    // HeadBucket alternative: any AccessDenied on missing key still proves DEV reachability
    if (status === 403 || status === 400) {
      /* reachable */
    } else if (String(e?.message || "").includes("UnknownError")) {
      fail("R2_UNREACHABLE", e?.name);
    }
  }
}

const { prisma, pool } = await openPrisma(dbUrl);
let inventory = null;
const results = {};
const probes = [];

try {
  const beforeGlobal = {
    media: await prisma.mediaAsset.count(),
    actors: await prisma.actor.count(),
    profiles: await prisma.artistProfile.count(),
    releases: await prisma.musicRelease.count(),
  };

  inventory = await seedPair(prisma, runId);

  // Onboard profiles via existing Studio API
  for (const who of ["a", "b"]) {
    const put = await httpJson("/api/artist/profile", {
      method: "PUT",
      token: inventory.tokens[who],
      body: {
        artisticName: inventory.pair[who].artisticName,
        country: "CL",
        biography: `Synthetic G5-B2 artist ${who.toUpperCase()}`,
      },
    });
    if (put.status !== 200 || !put.json?.id) {
      fail("PROFILE_ONBOARD_FAILED", { who, status: put.status });
    }
    inventory.profiles[who] = {
      id: put.json.id,
      actorRef: put.json.actorRef,
      artisticName: put.json.artisticName,
    };
  }

  const bytes = {
    aMaster: Buffer.from(`g5b2-a-master-${inventory.suffix}-${"A".repeat(64)}`),
    aPreview: Buffer.from(`g5b2-a-preview-${inventory.suffix}-${"P".repeat(32)}`),
    bMaster: Buffer.from(`g5b2-b-master-${inventory.suffix}-${"B".repeat(64)}`),
    bPreview: Buffer.from(`g5b2-b-preview-${inventory.suffix}-${"Q".repeat(32)}`),
  };
  // Distinct digests
  const digests = Object.fromEntries(
    Object.entries(bytes).map(([k, v]) => [k, sha256(v)])
  );
  if (new Set(Object.values(digests)).size !== 4) {
    fail("SYNTHETIC_DIGEST_COLLISION");
  }

  // ——— G5-06 ———
  const aMaster = await uploadAsset({
    prisma,
    s3,
    bucket: r2.bucket,
    token: inventory.tokens.a,
    profileId: inventory.profiles.a.id,
    actorRef: inventory.pair.a.actorRef,
    kind: "MASTER",
    bytes: bytes.aMaster,
    contentType: "audio/wav",
    idempotencyKey: `g5b2-a-master-${inventory.suffix}`,
    inventory,
  });
  const aPreview = await uploadAsset({
    prisma,
    s3,
    bucket: r2.bucket,
    token: inventory.tokens.a,
    profileId: inventory.profiles.a.id,
    actorRef: inventory.pair.a.actorRef,
    kind: "PREVIEW",
    bytes: bytes.aPreview,
    contentType: "audio/wav",
    idempotencyKey: `g5b2-a-preview-${inventory.suffix}`,
    inventory,
  });
  results["G5-06"] = {
    pass: Boolean(aMaster.ok && aPreview.ok),
    aMaster: {
      ok: aMaster.ok,
      status: aMaster.uploadStatus,
      keyFp: aMaster.storageKeyFp,
      shaMatch: aMaster.declaredSha256 === aMaster.verifiedSha256,
    },
    aPreview: {
      ok: aPreview.ok,
      status: aPreview.uploadStatus,
      keyFp: aPreview.storageKeyFp,
      shaMatch: aPreview.declaredSha256 === aPreview.verifiedSha256,
    },
  };

  // ——— G5-07 ———
  const bMaster = await uploadAsset({
    prisma,
    s3,
    bucket: r2.bucket,
    token: inventory.tokens.b,
    profileId: inventory.profiles.b.id,
    actorRef: inventory.pair.b.actorRef,
    kind: "MASTER",
    bytes: bytes.bMaster,
    contentType: "audio/wav",
    idempotencyKey: `g5b2-b-master-${inventory.suffix}`,
    inventory,
  });
  const bPreview = await uploadAsset({
    prisma,
    s3,
    bucket: r2.bucket,
    token: inventory.tokens.b,
    profileId: inventory.profiles.b.id,
    actorRef: inventory.pair.b.actorRef,
    kind: "PREVIEW",
    bytes: bytes.bPreview,
    contentType: "audio/wav",
    idempotencyKey: `g5b2-b-preview-${inventory.suffix}`,
    inventory,
  });
  const keys = inventory.assets.map((a) => a.storageKey);
  const distinctKeys = new Set(keys).size === 4;
  results["G5-07"] = {
    pass: Boolean(bMaster.ok && bPreview.ok && distinctKeys),
    bMaster: {
      ok: bMaster.ok,
      status: bMaster.uploadStatus,
      keyFp: bMaster.storageKeyFp,
      shaMatch: bMaster.declaredSha256 === bMaster.verifiedSha256,
    },
    bPreview: {
      ok: bPreview.ok,
      status: bPreview.uploadStatus,
      keyFp: bPreview.storageKeyFp,
      shaMatch: bPreview.declaredSha256 === bPreview.verifiedSha256,
    },
    distinctKeys,
  };

  // ——— G5-08 cross-profile ———
  const crossCases = [];

  const aOnBIntent = await httpJson("/api/media/upload/intent", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      artistProfileId: inventory.profiles.b.id,
      mediaKind: "PREVIEW",
      contentType: "audio/wav",
      sizeBytes: 8,
      sha256Hex: "a".repeat(64),
      idempotencyKey: `g5b2-cross-a-on-b-${inventory.suffix}`,
    },
  });
  crossCases.push({
    name: "A_intent_on_profile_B",
    status: aOnBIntent.status,
    error: aOnBIntent.json?.error ?? null,
    pass:
      [403, 404].includes(aOnBIntent.status) &&
      !hasPresignedLeak(aOnBIntent.json) &&
      !aOnBIntent.json?.grant,
  });

  const bOnAIntent = await httpJson("/api/media/upload/intent", {
    method: "POST",
    token: inventory.tokens.b,
    body: {
      artistProfileId: inventory.profiles.a.id,
      mediaKind: "PREVIEW",
      contentType: "audio/wav",
      sizeBytes: 8,
      sha256Hex: "b".repeat(64),
      idempotencyKey: `g5b2-cross-b-on-a-${inventory.suffix}`,
    },
  });
  crossCases.push({
    name: "B_intent_on_profile_A",
    status: bOnAIntent.status,
    error: bOnAIntent.json?.error ?? null,
    pass:
      [403, 404].includes(bOnAIntent.status) &&
      !hasPresignedLeak(bOnAIntent.json) &&
      !bOnAIntent.json?.grant,
  });

  const bCompleteA = await httpJson("/api/media/upload/complete", {
    method: "POST",
    token: inventory.tokens.b,
    body: {
      artistProfileId: inventory.profiles.b.id,
      mediaAssetId: aMaster.mediaAssetId,
    },
  });
  crossCases.push({
    name: "B_complete_A_master",
    status: bCompleteA.status,
    error: bCompleteA.json?.error ?? null,
    pass:
      bCompleteA.status === 403 &&
      bCompleteA.json?.error === "MEDIA_FORBIDDEN" &&
      !hasPresignedLeak(bCompleteA.json),
  });

  const aCompleteB = await httpJson("/api/media/upload/complete", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      artistProfileId: inventory.profiles.a.id,
      mediaAssetId: bMaster.mediaAssetId,
    },
  });
  crossCases.push({
    name: "A_complete_B_master",
    status: aCompleteB.status,
    error: aCompleteB.json?.error ?? null,
    pass:
      aCompleteB.status === 403 &&
      aCompleteB.json?.error === "MEDIA_FORBIDDEN" &&
      !hasPresignedLeak(aCompleteB.json),
  });

  const bPlayA = await httpJson("/api/media/playback/grant", {
    method: "POST",
    token: inventory.tokens.b,
    body: {
      artistProfileId: inventory.profiles.b.id,
      mediaAssetId: aPreview.mediaAssetId,
    },
  });
  crossCases.push({
    name: "B_playback_A_preview",
    status: bPlayA.status,
    error: bPlayA.json?.error ?? null,
    pass:
      bPlayA.status === 404 &&
      bPlayA.json?.error === "MEDIA_NOT_FOUND" &&
      !bPlayA.json?.url &&
      !hasPresignedLeak(bPlayA.json),
  });

  const aPlayB = await httpJson("/api/media/playback/grant", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      artistProfileId: inventory.profiles.a.id,
      mediaAssetId: bPreview.mediaAssetId,
    },
  });
  crossCases.push({
    name: "A_playback_B_preview",
    status: aPlayB.status,
    error: aPlayB.json?.error ?? null,
    pass:
      aPlayB.status === 404 &&
      aPlayB.json?.error === "MEDIA_NOT_FOUND" &&
      !aPlayB.json?.url &&
      !hasPresignedLeak(aPlayB.json),
  });

  // Synthetic DRAFT for B, then try to bind A's MASTER
  const draftB = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.b,
    body: {
      artistProfileId: inventory.profiles.b.id,
      title: "G5B2 Cross Probe Draft",
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "indie",
      soloCreator: true,
      primaryDisplayName: "B",
      tracks: [{ title: "T" }],
      draftIdempotencyKey: `g5b2-draft-b-${inventory.suffix}`,
    },
  });
  if (draftB.json?.value?.id) {
    inventory.releases.crossProbe = draftB.json.value.id;
    inventory.works.crossProbe = draftB.json.value.workId;
  }
  const crossBind = await httpJson(
    `/api/releases/${encodeURIComponent(inventory.releases.crossProbe || "x")}`,
    {
      method: "PATCH",
      token: inventory.tokens.b,
      body: {
        artistProfileId: inventory.profiles.b.id,
        tracks: [
          {
            title: "T",
            masterMediaAssetId: aMaster.mediaAssetId,
            previewMediaAssetId: null,
          },
        ],
      },
    }
  );
  crossCases.push({
    name: "B_draft_bind_A_master",
    status: crossBind.status,
    error: crossBind.json?.error ?? null,
    pass:
      crossBind.status === 403 &&
      crossBind.json?.error === "MEDIA_CROSS_PROFILE",
  });
  // Confirm DB not bound
  if (inventory.releases.crossProbe) {
    const track = await prisma.musicTrack.findFirst({
      where: { releaseId: inventory.releases.crossProbe },
    });
    crossCases.push({
      name: "B_draft_bind_A_master_db_unchanged",
      pass: track?.masterMediaAssetId !== aMaster.mediaAssetId,
      masterMediaAssetId: track?.masterMediaAssetId ?? null,
    });
  }

  const anonIntent = await httpJson("/api/media/upload/intent", {
    method: "POST",
    body: {
      artistProfileId: inventory.profiles.a.id,
      mediaKind: "PREVIEW",
      contentType: "audio/wav",
      sizeBytes: 8,
      sha256Hex: "c".repeat(64),
    },
  });
  crossCases.push({
    name: "anon_intent",
    status: anonIntent.status,
    error: anonIntent.json?.error ?? null,
    pass: anonIntent.status === 401 && !anonIntent.json?.grant,
  });

  const anonComplete = await httpJson("/api/media/upload/complete", {
    method: "POST",
    body: {
      artistProfileId: inventory.profiles.a.id,
      mediaAssetId: aMaster.mediaAssetId,
    },
  });
  crossCases.push({
    name: "anon_complete",
    status: anonComplete.status,
    error: anonComplete.json?.error ?? null,
    pass: anonComplete.status === 401,
  });

  const anonGrant = await httpJson("/api/media/playback/grant", {
    method: "POST",
    body: {
      artistProfileId: inventory.profiles.a.id,
      mediaAssetId: aPreview.mediaAssetId,
    },
  });
  crossCases.push({
    name: "anon_playback",
    status: anonGrant.status,
    error: anonGrant.json?.error ?? null,
    pass: anonGrant.status === 401 && !anonGrant.json?.url,
  });

  const forged = await httpJson("/api/media/upload/complete", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      artistProfileId: inventory.profiles.a.id,
      mediaAssetId: `ma_${"0".repeat(32)}`,
    },
  });
  crossCases.push({
    name: "forged_mediaAssetId_complete",
    status: forged.status,
    error: forged.json?.error ?? null,
    pass:
      forged.status === 404 &&
      forged.json?.error === "MEDIA_NOT_FOUND" &&
      !hasPresignedLeak(forged.json),
  });

  // Media state unchanged for A after cross probes
  const aMasterRow = await prisma.mediaAsset.findUnique({
    where: { id: aMaster.mediaAssetId },
  });
  const mediaUnchangedAfterCross =
    aMasterRow?.uploadStatus === "READY" &&
    aMasterRow?.verifiedSha256 === aMaster.verifiedSha256;

  results["G5-08"] = {
    pass: crossCases.every((c) => c.pass) && mediaUnchangedAfterCross,
    cases: crossCases,
    mediaUnchangedAfterCross,
  };

  // ——— G5-09 MASTER privacy ———
  const privacy = [];

  const masterGrant = await httpJson("/api/media/playback/grant", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      artistProfileId: inventory.profiles.a.id,
      mediaAssetId: aMaster.mediaAssetId,
    },
  });
  privacy.push({
    name: "MASTER_playback_denied",
    status: masterGrant.status,
    error: masterGrant.json?.error ?? null,
    pass:
      masterGrant.status === 404 &&
      masterGrant.json?.error === "MEDIA_NOT_FOUND" &&
      !masterGrant.json?.url,
  });

  privacy.push({
    name: "anon_grant_no_url",
    pass: anonGrant.status === 401 && !anonGrant.json?.url,
  });

  const anonObject = await fetch(
    `${r2.endpoint}/${r2.bucket}/${encodeURI(aMaster.storageKey)}`,
    { method: "GET" }
  );
  privacy.push({
    name: "anon_MASTER_object_GET",
    status: anonObject.status,
    pass: !anonObject.ok,
  });

  // Authorized short-lived PREVIEW grant (positive control for TTL/cache — not a MASTER leak)
  const previewGrant = await httpJson("/api/media/playback/grant", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      artistProfileId: inventory.profiles.a.id,
      mediaAssetId: aPreview.mediaAssetId,
    },
  });
  const expiresAt = previewGrant.json?.expiresAt
    ? Date.parse(previewGrant.json.expiresAt)
    : NaN;
  const ttlSec = (expiresAt - Date.now()) / 1000;
  privacy.push({
    name: "PREVIEW_grant_short_lived",
    status: previewGrant.status,
    cacheControl: previewGrant.cacheControl,
    ttlSecApprox: Number.isFinite(ttlSec) ? Math.round(ttlSec) : null,
    pass:
      previewGrant.status === 200 &&
      Boolean(previewGrant.json?.url) &&
      Number.isFinite(ttlSec) &&
      ttlSec > 0 &&
      ttlSec <= 90 &&
      /private/i.test(previewGrant.cacheControl || "") &&
      /no-store/i.test(previewGrant.cacheControl || ""),
  });
  // Do not log previewGrant.json.url

  // No permanent MASTER URL in release API (create draft A without media secrets)
  const draftA = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      artistProfileId: inventory.profiles.a.id,
      title: "G5B2 Privacy Draft",
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "indie",
      soloCreator: true,
      primaryDisplayName: "A",
      tracks: [{ title: "T", masterMediaAssetId: aMaster.mediaAssetId }],
      draftIdempotencyKey: `g5b2-draft-a-${inventory.suffix}`,
    },
  });
  if (draftA.json?.value?.id) {
    inventory.releases.privacy = draftA.json.value.id;
    inventory.works.privacy = draftA.json.value.workId;
  }
  const releaseBody = JSON.stringify(draftA.json ?? {});
  privacy.push({
    name: "release_response_no_storageKey_or_r2_host",
    status: draftA.status,
    pass:
      draftA.status === 200 &&
      !releaseBody.includes("storageKey") &&
      !releaseBody.includes(endpointHost) &&
      !releaseBody.includes("X-Amz-"),
  });

  // Signed URLs not persisted in MediaAsset row (BigInt-safe)
  const cols = await prisma.mediaAsset.findUnique({
    where: { id: aMaster.mediaAssetId },
  });
  const serialized = JSON.stringify(cols, (_k, v) =>
    typeof v === "bigint" ? v.toString() : v
  );
  privacy.push({
    name: "no_signed_url_in_MediaAsset_row",
    pass:
      !/X-Amz-|https?:\/\/.*r2\.cloudflarestorage/i.test(serialized) &&
      !String(cols?.storageKey || "").startsWith("http"),
  });

  results["G5-09"] = {
    pass: privacy.every((p) => p.pass),
    cases: privacy,
  };

  // Publish still off
  const publish = await httpJson(
    `/api/releases/${encodeURIComponent(inventory.releases.privacy || "x")}/publish`,
    {
      method: "POST",
      token: inventory.tokens.a,
      body: { artistProfileId: inventory.profiles.a.id },
    }
  );
  const publishOff =
    publish.status === 403 && publish.json?.error === "PUBLISH_HTTP_INACTIVE";

  const afterRequests = {
    media: await prisma.mediaAsset.count(),
    actors: await prisma.actor.count(),
    profiles: await prisma.artistProfile.count(),
    releases: await prisma.musicRelease.count(),
  };

  const manifest = {
    runId,
    createdAt: new Date().toISOString(),
    dbTarget,
    appOrigin: APP_ORIGIN,
    r2: {
      bucket: r2.bucket,
      endpointHost,
      region: r2.region,
    },
    httpPublishDevActivation: false,
    pair: inventory.pair,
    profiles: inventory.profiles,
    sessions: inventory.sessions,
    tokenFingerprints: inventory.tokenFingerprints,
    assets: inventory.assets.map((a) => ({
      id: a.id,
      kind: a.kind,
      profileId: a.profileId,
      actorRef: a.actorRef,
      storageKey: a.storageKey,
      storageKeyFp: a.storageKeyFp,
      declaredSha256: a.declaredSha256,
      verifiedSha256: a.verifiedSha256,
      uploadStatus: a.uploadStatus,
      objectCreated: a.objectCreated,
      completed: a.completed,
      cleanupStatus: a.cleanupStatus,
    })),
    releases: inventory.releases,
    works: inventory.works,
  };
  fs.writeFileSync(path.join(runDir, "manifest.json"), JSON.stringify(manifest, null, 2), {
    mode: 0o600,
  });

  const { report: cleanupReport, residual } = await cleanupRun({
    prisma,
    s3,
    bucket: r2.bucket,
    inventory,
  });

  const preexistingMediaIntact =
    (await prisma.mediaAsset.count()) === beforeGlobal.media;
  // after cleanup, global media should return to before (run-owned removed)
  const cleanupVerified =
    residual.media === 0 &&
    residual.releases === 0 &&
    residual.works === 0 &&
    residual.profiles === 0 &&
    residual.sessions === 0 &&
    residual.actors === 0 &&
    cleanupReport.r2Residual.length === 0 &&
    cleanupReport.r2AbsentVerified === cleanupReport.r2Deleted &&
    preexistingMediaIntact;

  const allPass =
    results["G5-06"]?.pass &&
    results["G5-07"]?.pass &&
    results["G5-08"]?.pass &&
    results["G5-09"]?.pass &&
    inventory.assets.filter((a) => a.uploadStatus === "READY").length === 4 &&
    publishOff &&
    cleanupVerified;

  let marker = "MOC_PILOT_002C_D6_G5_B2_BLOCKED";
  if (allPass) marker = "MOC_PILOT_002C_D6_G5_B2_TECHNICAL_PASS";
  else if (
    results["G5-06"]?.pass ||
    results["G5-07"]?.pass ||
    results["G5-08"]?.pass ||
    results["G5-09"]?.pass
  ) {
    marker = "MOC_PILOT_002C_D6_G5_B2_PARTIAL";
  }

  const summary = {
    ok: marker === "MOC_PILOT_002C_D6_G5_B2_TECHNICAL_PASS",
    marker,
    authorization: "MOC_PILOT_002C_D6_G5_B2_IMPLEMENTATION_AUTHORIZED",
    preserves: [
      "MOC_PILOT_002C_D6_G4_ACCEPTED_DEV",
      "MOC_PILOT_002C_D6_G5_A_HARNESS_PASS",
      "MOC_PILOT_002C_D6_G5_A1_AUTHZ_PASS",
      "MOC_PILOT_002C_D6_G5_B1_B3_PARTIAL",
      "MOC_PILOT_002C_D6_G5_B3A_TECHNICAL_PASS",
    ],
    doesNotEmit: "MOC_PILOT_002C_D6_G5_B_MULTIARTIST_PASS",
    runId,
    runDir,
    dbTarget,
    appOrigin: APP_ORIGIN,
    r2: { bucket: r2.bucket, endpointHost },
    httpPublishDevActivation: false,
    publishOff,
    browserCors: false,
    counts: { beforeGlobal, afterRequests, residual },
    results,
    cleanupReport,
    cleanupVerified,
    preexistingMediaIntact,
  };

  fs.writeFileSync(path.join(runDir, "results.json"), JSON.stringify(summary, null, 2), {
    mode: 0o600,
  });
  console.log(JSON.stringify(summary, null, 2));
  process.exit(marker === "MOC_PILOT_002C_D6_G5_B2_BLOCKED" ? 2 : 0);
} catch (e) {
  try {
    if (inventory) {
      const r2Loaded2 = loadR2(env);
      if (r2Loaded2.ok) {
        const s3b = new S3Client({
          region: r2Loaded2.config.region,
          endpoint: r2Loaded2.config.endpoint,
          credentials: {
            accessKeyId: r2Loaded2.config.accessKeyId,
            secretAccessKey: r2Loaded2.config.secretAccessKey,
          },
          forcePathStyle: true,
        });
        await cleanupRun({
          prisma,
          s3: s3b,
          bucket: r2Loaded2.config.bucket,
          inventory,
        });
      }
    }
  } catch (cleanupErr) {
    console.error(JSON.stringify({ cleanupError: String(cleanupErr) }));
  }
  fail("RUNTIME", String(e?.stack || e));
} finally {
  await prisma.$disconnect();
  await pool.end();
}
