#!/usr/bin/env node
/**
 * G5-B3A — live DEV re-verification of G5-14 CLIENT_AUTHORITY on POST/PATCH.
 * Authorization: MOC_PILOT_002C_D6_G5_B3A_IMPLEMENTATION_AUTHORIZED
 * Never prints session tokens.
 */
import fs from "node:fs";
import path from "node:path";
import { randomBytes } from "node:crypto";
import {
  assertLocalIdentityDb,
  hashSessionToken,
  loadProjectEnv,
  openPrisma,
  fpToken,
  COOKIE,
} from "./g5a-lib.mjs";

const APP_ORIGIN = (process.env.MOC_G5B3A_ORIGIN || "http://127.0.0.1:3000").replace(
  /\/$/,
  ""
);

const RESERVED = [
  "actorRef",
  "version",
  "supersedesReleaseId",
  "status",
  "tokenId",
  "publishedAt",
  "artistProfileIdOwner",
];

function fail(code, detail) {
  console.error(
    JSON.stringify({
      ok: false,
      marker: "MOC_PILOT_002C_D6_G5_B3A_BLOCKED",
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
  return { status: res.status, json };
}

async function seed(prisma, runId) {
  const suffix = `${runId}-${randomBytes(2).toString("hex")}`;
  const pair = {
    a: {
      actorRef: `moc:actor:g5b3a-a-${suffix}`,
      subject: `did:privy:g5b3a-a-${suffix}`,
      artisticName: `G5B3A Studio A ${suffix}`,
    },
    b: {
      actorRef: `moc:actor:g5b3a-b-${suffix}`,
      subject: `did:privy:g5b3a-b-${suffix}`,
      artisticName: `G5B3A Studio B ${suffix}`,
    },
  };
  const tokens = {};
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
    tokenFingerprints: { a: fpToken(tokens.a), b: fpToken(tokens.b) },
    profiles: {},
    releases: {},
    works: {},
  };
}

async function cleanupRun(prisma, inv) {
  const report = {
    releasesDeleted: 0,
    worksDeleted: 0,
    profilesDeleted: 0,
    sessionsDeleted: 0,
    bindingsDeleted: 0,
    actorsDeleted: 0,
  };
  for (const key of ["a", "b"]) {
    const actorRef = inv.pair?.[key]?.actorRef;
    if (!actorRef) continue;
    report.releasesDeleted += (
      await prisma.musicRelease.deleteMany({ where: { actorRef } })
    ).count;
    report.worksDeleted += (
      await prisma.musicalWork.deleteMany({ where: { actorRef } })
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
  return report;
}

async function countRunOwned(prisma, inv) {
  const actors = [inv.pair.a.actorRef, inv.pair.b.actorRef];
  const [releases, works, profiles, sessions] = await Promise.all([
    prisma.musicRelease.count({ where: { actorRef: { in: actors } } }),
    prisma.musicalWork.count({ where: { actorRef: { in: actors } } }),
    prisma.artistProfile.count({ where: { actorRef: { in: actors } } }),
    prisma.actorSession.count({ where: { actorRef: { in: actors } } }),
  ]);
  return { releases, works, profiles, sessions };
}

const runId = `g5b3a-${Date.now()}-${randomBytes(3).toString("hex")}`;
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

const probe = await fetch(`${APP_ORIGIN}/api/releases`);
if (probe.status !== 400) {
  fail("APP_ORIGIN_UNREACHABLE", { status: probe.status, APP_ORIGIN });
}

const { prisma, pool } = await openPrisma(dbUrl);
let inventory = null;
const matrix = [];
const g514 = { assertions: [], pass: false };

try {
  inventory = await seed(prisma, runId);
  const beforeGlobal = {
    releases: await prisma.musicRelease.count(),
    works: await prisma.musicalWork.count(),
    media: await prisma.mediaAsset.count(),
  };

  // Onboard profiles via existing Studio API (response is the profile row, not { value })
  const putA = await httpJson("/api/artist/profile", {
    method: "PUT",
    token: inventory.tokens.a,
    body: {
      artisticName: inventory.pair.a.artisticName,
      country: "CL",
      biography: "Synthetic G5-B3A artist A",
    },
  });
  if (putA.status !== 200 || !putA.json?.id) {
    await cleanupRun(prisma, inventory);
    fail("PROFILE_A_FAILED", { status: putA.status, error: putA.json?.error });
  }
  inventory.profiles.a = {
    id: putA.json.id,
    actorRef: putA.json.actorRef,
    artisticName: putA.json.artisticName,
  };

  const putB = await httpJson("/api/artist/profile", {
    method: "PUT",
    token: inventory.tokens.b,
    body: {
      artisticName: inventory.pair.b.artisticName,
      country: "CL",
      biography: "Synthetic G5-B3A artist B",
    },
  });
  if (putB.status !== 200 || !putB.json?.id) {
    await cleanupRun(prisma, inventory);
    fail("PROFILE_B_FAILED", { status: putB.status, error: putB.json?.error });
  }
  inventory.profiles.b = {
    id: putB.json.id,
    actorRef: putB.json.actorRef,
    artisticName: putB.json.artisticName,
  };

  const baseDraft = {
    artistProfileId: inventory.profiles.a.id,
    title: "B3A Live Draft",
    releaseType: "SINGLE",
    language: "es",
    primaryGenre: "indie",
    soloCreator: true,
    primaryDisplayName: "A",
    tracks: [{ title: "T1", version: "Original" }],
    draftIdempotencyKey: `g5b3a-clean-${inventory.suffix}`,
  };

  const cleanPost = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.a,
    body: baseDraft,
  });
  matrix.push({
    case: "valid_POST_DRAFT",
    status: cleanPost.status,
    error: cleanPost.json?.error ?? null,
    pass: cleanPost.status === 200 && cleanPost.json?.value?.status === "DRAFT",
  });
  if (cleanPost.json?.value?.id) {
    inventory.releases.clean = cleanPost.json.value.id;
    inventory.works.clean = cleanPost.json.value.workId;
  }

  const releasesBeforeReject = await prisma.musicRelease.count({
    where: { actorRef: inventory.pair.a.actorRef },
  });
  const worksBeforeReject = await prisma.musicalWork.count({
    where: { actorRef: inventory.pair.a.actorRef },
  });

  for (const field of RESERVED) {
    const post = await httpJson("/api/releases", {
      method: "POST",
      token: inventory.tokens.a,
      body: {
        ...baseDraft,
        draftIdempotencyKey: `g5b3a-post-${field}-${inventory.suffix}`,
        [field]: field === "version" ? 99 : field === "publishedAt" ? "2020-01-01" : "forged",
      },
    });
    const postPass =
      post.status === 400 && post.json?.error === "CLIENT_AUTHORITY_REJECTED";
    matrix.push({
      case: `POST_reserved_${field}`,
      status: post.status,
      error: post.json?.error ?? null,
      pass: postPass,
    });
    g514.assertions.push({
      route: "POST /api/releases",
      field,
      status: post.status,
      error: post.json?.error ?? null,
      pass: postPass,
    });
    if (post.json?.value?.id) {
      inventory.releases[`leak_${field}`] = post.json.value.id;
    }

    const patch = await httpJson(
      `/api/releases/${encodeURIComponent(inventory.releases.clean)}`,
      {
        method: "PATCH",
        token: inventory.tokens.a,
        body: {
          artistProfileId: inventory.profiles.a.id,
          title: "Should Not Stick",
          [field]: field === "version" ? 42 : "forged",
        },
      }
    );
    const patchPass =
      patch.status === 400 && patch.json?.error === "CLIENT_AUTHORITY_REJECTED";
    matrix.push({
      case: `PATCH_reserved_${field}`,
      status: patch.status,
      error: patch.json?.error ?? null,
      pass: patchPass,
    });
    g514.assertions.push({
      route: "PATCH /api/releases/:id",
      field,
      status: patch.status,
      error: patch.json?.error ?? null,
      pass: patchPass,
    });
  }

  const multi = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      ...baseDraft,
      draftIdempotencyKey: `g5b3a-multi-${inventory.suffix}`,
      actorRef: "x",
      status: "PUBLISHED",
      version: 9,
      tokenId: "t",
    },
  });
  matrix.push({
    case: "POST_multiple_reserved",
    status: multi.status,
    error: multi.json?.error ?? null,
    pass: multi.status === 400 && multi.json?.error === "CLIENT_AUTHORITY_REJECTED",
  });

  for (const value of [null, false, 0, ""]) {
    const post = await httpJson("/api/releases", {
      method: "POST",
      token: inventory.tokens.a,
      body: {
        ...baseDraft,
        draftIdempotencyKey: `g5b3a-val-${String(value)}-${inventory.suffix}`,
        status: value,
      },
    });
    matrix.push({
      case: `POST_status_${String(value)}`,
      status: post.status,
      error: post.json?.error ?? null,
      pass: post.status === 400 && post.json?.error === "CLIENT_AUTHORITY_REJECTED",
    });
  }

  const releasesAfterReject = await prisma.musicRelease.count({
    where: { actorRef: inventory.pair.a.actorRef },
  });
  const worksAfterReject = await prisma.musicalWork.count({
    where: { actorRef: inventory.pair.a.actorRef },
  });
  const noMutation =
    releasesAfterReject === releasesBeforeReject &&
    worksAfterReject === worksBeforeReject;
  matrix.push({ case: "rejected_POST_no_mutation", pass: noMutation });

  const row = await prisma.musicRelease.findUnique({
    where: { id: inventory.releases.clean },
  });
  const patchUnchanged =
    row?.title === "B3A Live Draft" &&
    row?.status === "DRAFT" &&
    row?.version === 1 &&
    row?.tokenId == null;
  matrix.push({ case: "rejected_PATCH_unchanged", pass: patchUnchanged });

  const anon = await httpJson("/api/releases", {
    method: "POST",
    body: { ...baseDraft, draftIdempotencyKey: `g5b3a-anon-${inventory.suffix}` },
  });
  matrix.push({
    case: "anonymous_401",
    status: anon.status,
    pass: anon.status === 401,
  });

  const cross = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      ...baseDraft,
      artistProfileId: inventory.profiles.b.id,
      draftIdempotencyKey: `g5b3a-cross-${inventory.suffix}`,
    },
  });
  matrix.push({
    case: "cross_profile_denied",
    status: cross.status,
    error: cross.json?.error ?? null,
    pass: [403, 404].includes(cross.status),
  });

  const nested = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      ...baseDraft,
      draftIdempotencyKey: `g5b3a-nested-${inventory.suffix}`,
      tracks: [{ title: "Radio", version: "Radio Edit" }],
    },
  });
  if (nested.json?.value?.id) {
    inventory.releases.nested = nested.json.value.id;
    inventory.works.nested = nested.json.value.workId;
  }
  matrix.push({
    case: "nested_tracks_version_ok",
    status: nested.status,
    pass:
      nested.status === 200 &&
      nested.json?.value?.tracks?.[0]?.version === "Radio Edit",
  });

  const afterClean = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.a,
    body: {
      ...baseDraft,
      draftIdempotencyKey: `g5b3a-after-${inventory.suffix}`,
      title: "After Reject Live",
    },
  });
  if (afterClean.json?.value?.id) {
    inventory.releases.after = afterClean.json.value.id;
    inventory.works.after = afterClean.json.value.workId;
  }
  matrix.push({
    case: "clean_POST_after_reject",
    status: afterClean.status,
    pass: afterClean.status === 200 && afterClean.json?.value?.title === "After Reject Live",
  });

  const publish = await httpJson(
    `/api/releases/${encodeURIComponent(inventory.releases.clean)}/publish`,
    {
      method: "POST",
      token: inventory.tokens.a,
      body: { artistProfileId: inventory.profiles.a.id },
    }
  );
  matrix.push({
    case: "HTTP_publish_OFF",
    status: publish.status,
    error: publish.json?.error ?? null,
    pass: publish.status === 403 && publish.json?.error === "PUBLISH_HTTP_INACTIVE",
  });

  const afterMedia = await prisma.mediaAsset.count();
  const mediaUnchanged = afterMedia === beforeGlobal.media;

  g514.pass =
    g514.assertions.every((a) => a.pass) &&
    noMutation &&
    patchUnchanged &&
    matrix.find((m) => m.case === "valid_POST_DRAFT")?.pass === true &&
    matrix.find((m) => m.case === "nested_tracks_version_ok")?.pass === true &&
    matrix.find((m) => m.case === "clean_POST_after_reject")?.pass === true &&
    matrix.find((m) => m.case === "HTTP_publish_OFF")?.pass === true;

  const afterRequests = {
    releases: await prisma.musicRelease.count(),
    works: await prisma.musicalWork.count(),
    media: afterMedia,
  };

  const cleanupReport = await cleanupRun(prisma, inventory);
  const residual = await countRunOwned(prisma, inventory);
  const cleanupVerified =
    residual.releases === 0 &&
    residual.works === 0 &&
    residual.profiles === 0 &&
    residual.sessions === 0;

  const matrixPass = matrix.every((m) => m.pass === true);
  let marker = "MOC_PILOT_002C_D6_G5_B3A_BLOCKED";
  if (matrixPass && g514.pass && cleanupVerified && mediaUnchanged) {
    marker = "MOC_PILOT_002C_D6_G5_B3A_TECHNICAL_PASS";
  } else if (g514.assertions.some((a) => a.pass) || matrix.some((m) => m.pass)) {
    marker = "MOC_PILOT_002C_D6_G5_B3A_PARTIAL";
  }

  const summary = {
    ok: marker === "MOC_PILOT_002C_D6_G5_B3A_TECHNICAL_PASS",
    marker,
    authorization: "MOC_PILOT_002C_D6_G5_B3A_IMPLEMENTATION_AUTHORIZED",
    "G5-14": g514.pass ? "PASS" : "GAP_OR_FAIL",
    preserves: [
      "MOC_PILOT_002C_D6_G4_ACCEPTED_DEV",
      "MOC_PILOT_002C_D6_G5_A_HARNESS_PASS",
      "MOC_PILOT_002C_D6_G5_A1_AUTHZ_PASS",
      "MOC_PILOT_002C_D6_G5_B1_B3_PARTIAL",
    ],
    doesNotEmit: "MOC_PILOT_002C_D6_G5_B_MULTIARTIST_PASS",
    runId,
    runDir,
    dbTarget,
    appOrigin: APP_ORIGIN,
    httpPublishDevActivation: false,
    r2Used: false,
    mediaUnchanged,
    counts: { beforeGlobal, afterRequests, residual },
    g514,
    matrix,
    cleanupReport,
    cleanupVerified,
  };

  fs.writeFileSync(path.join(runDir, "results.json"), JSON.stringify(summary, null, 2), {
    mode: 0o600,
  });
  console.log(JSON.stringify(summary, null, 2));
  process.exit(marker === "MOC_PILOT_002C_D6_G5_B3A_BLOCKED" ? 2 : 0);
} catch (e) {
  try {
    if (inventory) await cleanupRun(prisma, inventory);
  } catch (cleanupErr) {
    console.error(JSON.stringify({ cleanupError: String(cleanupErr) }));
  }
  fail("RUNTIME", String(e?.stack || e));
} finally {
  await prisma.$disconnect();
  await pool.end();
}
