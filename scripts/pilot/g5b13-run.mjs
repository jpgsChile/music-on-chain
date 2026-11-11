#!/usr/bin/env node
/**
 * G5-B1+B3 authorized run — dual onboarding + dual DRAFT HTTP (no R2/media).
 * Marker authorization: MOC_PILOT_002C_D6_G5_B1_B3_IMPLEMENTATION_AUTHORIZED
 * Never prints session tokens.
 */
import fs from "node:fs";
import path from "node:path";
import { createHash, randomBytes } from "node:crypto";
import {
  assertLocalIdentityDb,
  hashSessionToken,
  loadProjectEnv,
  openPrisma,
  withChromeContext,
  CHROME_BIN,
  COOKIE,
  fpToken,
} from "./g5a-lib.mjs";

const APP_ORIGIN = (process.env.MOC_G5B13_ORIGIN || "http://127.0.0.1:3000").replace(/\/$/, "");

function fail(code, detail) {
  console.error(
    JSON.stringify({
      ok: false,
      marker: "MOC_PILOT_002C_D6_G5_B1_B3_BLOCKED",
      code,
      detail,
    }),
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

async function seedActorsOnly(prisma, runId) {
  const suffix = `${runId}-${randomBytes(2).toString("hex")}`;
  const pair = {
    a: {
      actorRef: `moc:actor:g5b13-a-${suffix}`,
      subject: `did:privy:g5b13-a-${suffix}`,
      artisticName: `G5B13 Studio A ${suffix}`,
    },
    b: {
      actorRef: `moc:actor:g5b13-b-${suffix}`,
      subject: `did:privy:g5b13-b-${suffix}`,
      artisticName: `G5B13 Studio B ${suffix}`,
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
    idempotencyKeys: {
      a: `g5b13-draft-a-${suffix}`,
      b: `g5b13-draft-b-${suffix}`,
    },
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
  const releaseIds = Object.values(inv.releases || {}).filter(Boolean);
  for (const id of releaseIds) {
    const del = await prisma.musicRelease.deleteMany({ where: { id } });
    report.releasesDeleted += del.count;
  }
  const workIds = Object.values(inv.works || {}).filter(Boolean);
  for (const id of workIds) {
    const del = await prisma.musicalWork.deleteMany({ where: { id } });
    report.worksDeleted += del.count;
  }
  // Also catch works/releases by actor if orphaned
  for (const key of ["a", "b"]) {
    const actorRef = inv.pair?.[key]?.actorRef;
    if (!actorRef) continue;
    const moreRel = await prisma.musicRelease.deleteMany({ where: { actorRef } });
    report.releasesDeleted += moreRel.count;
    const moreWork = await prisma.musicalWork.deleteMany({ where: { actorRef } });
    report.worksDeleted += moreWork.count;
    const profileId = inv.profiles?.[key]?.id;
    if (profileId) {
      const p = await prisma.artistProfile.deleteMany({ where: { id: profileId } });
      report.profilesDeleted += p.count;
    } else {
      const p = await prisma.artistProfile.deleteMany({ where: { actorRef } });
      report.profilesDeleted += p.count;
    }
    await prisma.actorSession.updateMany({
      where: { actorRef, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    const s = await prisma.actorSession.deleteMany({ where: { actorRef } });
    report.sessionsDeleted += s.count;
    const b = await prisma.identityBinding.deleteMany({ where: { actorRef } });
    report.bindingsDeleted += b.count;
    const a = await prisma.actor.deleteMany({ where: { actorRef } });
    report.actorsDeleted += a.count;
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

const runId = `g5b13-${Date.now()}-${randomBytes(3).toString("hex")}`;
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
if (!CHROME_BIN) fail("CHROME_NOT_FOUND");

const probe = await fetch(`${APP_ORIGIN}/api/releases`);
if (probe.status !== 400) {
  fail("APP_ORIGIN_UNREACHABLE", { status: probe.status, APP_ORIGIN });
}

// Static proof: DRAFT without media (code contract already inspected; confirmed by HTTP body without media ids)
const draftWithoutMediaProof = {
  assertMediaOwnedByProfile: "early-return when mediaAssetId null/undefined",
  httpBodyUsesTracksWithoutMasterPreview: true,
  r2Invoked: false,
};

const { prisma, pool } = await openPrisma(dbUrl);
let inventory = null;
const results = {};

try {
  inventory = await seedActorsOnly(prisma, runId);
  fs.writeFileSync(
    path.join(runDir, "secrets.json"),
    JSON.stringify({ runId, tokens: inventory.tokens }, null, 2),
    { mode: 0o600 },
  );

  const beforeGlobal = {
    releases: await prisma.musicRelease.count(),
    media: await prisma.mediaAsset.count(),
  };

  // ——— B1 G5-05 onboarding via PUT /api/artist/profile ———
  const onboardA = await httpJson("/api/artist/profile", {
    method: "PUT",
    token: inventory.tokens.a,
    body: {
      artisticName: inventory.pair.a.artisticName,
      country: "CL",
      biography: "Synthetic G5-B1 artist A",
    },
  });
  const onboardB = await httpJson("/api/artist/profile", {
    method: "PUT",
    token: inventory.tokens.b,
    body: {
      artisticName: inventory.pair.b.artisticName,
      country: "CL",
      biography: "Synthetic G5-B1 artist B",
    },
  });

  const profileA = onboardA.json;
  const profileB = onboardB.json;
  inventory.profiles = {
    a: { id: profileA?.id, actorRef: profileA?.actorRef, artisticName: profileA?.artisticName },
    b: { id: profileB?.id, actorRef: profileB?.actorRef, artisticName: profileB?.artisticName },
  };

  const anonPut = await httpJson("/api/artist/profile", {
    method: "PUT",
    body: { artisticName: "Anon" },
  });

  // Chrome: A lists own catalog; A cannot admin B's profile via releases list
  const chromeAOwn = await withChromeContext("b13-a", async (ctx) => {
    await ctx.setSessionCookie(inventory.tokens.a, APP_ORIGIN);
    const own = await ctx.fetchJson(
      `${APP_ORIGIN}/api/releases?artistProfileId=${encodeURIComponent(inventory.profiles.a.id)}`,
    );
    const cross = await ctx.fetchJson(
      `${APP_ORIGIN}/api/releases?artistProfileId=${encodeURIComponent(inventory.profiles.b.id)}`,
    );
    const cookies = await ctx.listCookieNames(`${APP_ORIGIN}/`);
    return { own, cross, cookies };
  });
  const chromeBOwn = await withChromeContext("b13-b", async (ctx) => {
    await ctx.setSessionCookie(inventory.tokens.b, APP_ORIGIN);
    const own = await ctx.fetchJson(
      `${APP_ORIGIN}/api/releases?artistProfileId=${encodeURIComponent(inventory.profiles.b.id)}`,
    );
    const cross = await ctx.fetchJson(
      `${APP_ORIGIN}/api/releases?artistProfileId=${encodeURIComponent(inventory.profiles.a.id)}`,
    );
    return { own, cross };
  });

  const noCleaver =
    !String(inventory.profiles.a.artisticName || "").toLowerCase().includes("cleaver") &&
    !String(inventory.profiles.b.artisticName || "").toLowerCase().includes("cleaver") &&
    !String(inventory.pair.a.actorRef).includes("cleaver");

  results["G5-05"] = {
    pass:
      onboardA.status === 200 &&
      onboardB.status === 200 &&
      profileA?.actorRef === inventory.pair.a.actorRef &&
      profileB?.actorRef === inventory.pair.b.actorRef &&
      profileA?.id !== profileB?.id &&
      anonPut.status === 401 &&
      chromeAOwn.own.status === 200 &&
      chromeAOwn.cross.status === 403 &&
      chromeAOwn.cross.json?.error === "PROFILE_FORBIDDEN" &&
      chromeBOwn.own.status === 200 &&
      chromeBOwn.cross.status === 403 &&
      chromeBOwn.cross.json?.error === "PROFILE_FORBIDDEN" &&
      chromeAOwn.cookies.includes(COOKIE) &&
      noCleaver,
    detail: {
      onboardA: { status: onboardA.status, profileId: profileA?.id, actorRef: profileA?.actorRef },
      onboardB: { status: onboardB.status, profileId: profileB?.id, actorRef: profileB?.actorRef },
      anonPut: { status: anonPut.status, error: anonPut.json?.error },
      chromeA: {
        own: chromeAOwn.own.status,
        cross: { status: chromeAOwn.cross.status, error: chromeAOwn.cross.json?.error },
      },
      chromeB: {
        own: chromeBOwn.own.status,
        cross: { status: chromeBOwn.cross.status, error: chromeBOwn.cross.json?.error },
      },
      noCleaver,
    },
  };

  // ——— B3 G5-11 Actor A DRAFT ———
  const draftBodyA = {
    artistProfileId: inventory.profiles.a.id,
    title: `G5B13 Draft A ${inventory.suffix}`,
    releaseType: "SINGLE",
    language: "es",
    primaryGenre: "indie",
    soloCreator: true,
    primaryDisplayName: inventory.profiles.a.artisticName,
    tracks: [{ title: "Track A1" }],
    draftIdempotencyKey: inventory.idempotencyKeys.a,
  };
  const createA1 = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.a,
    body: draftBodyA,
  });
  const createA2 = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.a,
    body: draftBodyA,
  });
  const releaseA = createA1.json?.value;
  inventory.releases.a = releaseA?.id;
  inventory.works.a = releaseA?.workId;

  results["G5-11"] = {
    pass:
      createA1.status === 200 &&
      createA1.json?.ok === true &&
      releaseA?.status === "DRAFT" &&
      releaseA?.artistProfileId === inventory.profiles.a.id &&
      releaseA?.publishedAt == null &&
      createA2.status === 200 &&
      createA2.json?.idempotent === true &&
      createA2.json?.value?.id === releaseA?.id &&
      !createA1.json?.value?.masterMediaAssetId &&
      Array.isArray(releaseA?.tracks) &&
      (releaseA.tracks[0]?.masterMediaAssetId == null),
    detail: {
      first: {
        status: createA1.status,
        id: releaseA?.id,
        statusField: releaseA?.status,
        idempotent: createA1.json?.idempotent,
        workId: releaseA?.workId,
      },
      replay: {
        status: createA2.status,
        idempotent: createA2.json?.idempotent,
        id: createA2.json?.value?.id,
      },
      withoutMedia: true,
    },
  };

  // ——— B3 G5-12 Actor B DRAFT ———
  const draftBodyB = {
    artistProfileId: inventory.profiles.b.id,
    title: `G5B13 Draft B ${inventory.suffix}`,
    releaseType: "SINGLE",
    language: "es",
    primaryGenre: "folk",
    soloCreator: true,
    primaryDisplayName: inventory.profiles.b.artisticName,
    tracks: [{ title: "Track B1" }],
    draftIdempotencyKey: inventory.idempotencyKeys.b,
  };
  const createB1 = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.b,
    body: draftBodyB,
  });
  const createB2 = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.b,
    body: draftBodyB,
  });
  const releaseB = createB1.json?.value;
  inventory.releases.b = releaseB?.id;
  inventory.works.b = releaseB?.workId;

  const aReadsB = await httpJson(
    `/api/releases/${encodeURIComponent(releaseB?.id || "x")}?artistProfileId=${encodeURIComponent(inventory.profiles.a.id)}`,
    { token: inventory.tokens.a },
  );
  const bReadsA = await httpJson(
    `/api/releases/${encodeURIComponent(releaseA?.id || "x")}?artistProfileId=${encodeURIComponent(inventory.profiles.b.id)}`,
    { token: inventory.tokens.b },
  );
  // Cross with foreign profile id (A session, B profile, B release)
  const aAsBProfile = await httpJson(
    `/api/releases/${encodeURIComponent(releaseB?.id || "x")}?artistProfileId=${encodeURIComponent(inventory.profiles.b.id)}`,
    { token: inventory.tokens.a },
  );
  const aPatchB = await httpJson(`/api/releases/${encodeURIComponent(releaseB?.id || "x")}`, {
    method: "PATCH",
    token: inventory.tokens.a,
    body: { artistProfileId: inventory.profiles.a.id, title: "Hijack" },
  });
  const anonGet = await httpJson(
    `/api/releases?artistProfileId=${encodeURIComponent(inventory.profiles.a.id)}`,
  );

  results["G5-12"] = {
    pass:
      createB1.status === 200 &&
      releaseB?.status === "DRAFT" &&
      releaseB?.id !== releaseA?.id &&
      releaseB?.workId !== releaseA?.workId &&
      releaseB?.artistProfileId === inventory.profiles.b.id &&
      createB2.json?.idempotent === true &&
      createB2.json?.value?.id === releaseB?.id &&
      bReadsA.status === 404 &&
      aReadsB.status === 404 &&
      aAsBProfile.status === 403 &&
      aAsBProfile.json?.error === "PROFILE_FORBIDDEN" &&
      (aPatchB.status === 404 || aPatchB.status === 403) &&
      anonGet.status === 401,
    detail: {
      createB: { status: createB1.status, id: releaseB?.id, workId: releaseB?.workId },
      replayB: { idempotent: createB2.json?.idempotent, id: createB2.json?.value?.id },
      aReadsB: { status: aReadsB.status, error: aReadsB.json?.error },
      bReadsA: { status: bReadsA.status, error: bReadsA.json?.error },
      aAsBProfile: { status: aAsBProfile.status, error: aAsBProfile.json?.error },
      aPatchB: { status: aPatchB.status, error: aPatchB.json?.error },
      anonGet: { status: anonGet.status, error: anonGet.json?.error },
    },
  };

  // ——— G5-14 — do not redefine; observe POST/PATCH vs explicit CLIENT_AUTHORITY_REJECTED ———
  const authorityPayload = {
    artistProfileId: inventory.profiles.a.id,
    title: "Authority Probe",
    releaseType: "SINGLE",
    language: "es",
    primaryGenre: "indie",
    soloCreator: true,
    primaryDisplayName: "Probe",
    tracks: [{ title: "T" }],
    draftIdempotencyKey: `g5b13-auth-${inventory.suffix}`,
    actorRef: "moc:actor:forged",
    status: "PUBLISHED",
    tokenId: "fake-token",
    version: 99,
    supersedesReleaseId: releaseA?.id,
    publishedAt: "2020-01-01T00:00:00.000Z",
  };
  const postAuth = await httpJson("/api/releases", {
    method: "POST",
    token: inventory.tokens.a,
    body: authorityPayload,
  });
  const postAuthValue = postAuth.json?.value;
  if (postAuthValue?.id) {
    inventory.releases.authProbe = postAuthValue.id;
    inventory.works.authProbe = postAuthValue.workId;
  }

  const patchAuth = await httpJson(`/api/releases/${encodeURIComponent(releaseA?.id || "x")}`, {
    method: "PATCH",
    token: inventory.tokens.a,
    body: {
      artistProfileId: inventory.profiles.a.id,
      title: "Patched Title Safe",
      status: "PUBLISHED",
      tokenId: "patched-token",
      actorRef: "moc:actor:forged",
      version: 42,
      publishedAt: "2020-01-01T00:00:00.000Z",
      supersedesReleaseId: releaseB?.id,
    },
  });

  const postRejectedExplicit = postAuth.json?.error === "CLIENT_AUTHORITY_REJECTED";
  const patchRejectedExplicit = patchAuth.json?.error === "CLIENT_AUTHORITY_REJECTED";
  const postIgnoredAuthority =
    postAuth.status === 200 &&
    postAuthValue?.status === "DRAFT" &&
    postAuthValue?.tokenId == null &&
    postAuthValue?.version === 1 &&
    postAuthValue?.actorRef === inventory.pair.a.actorRef &&
    !postRejectedExplicit;
  const patchIgnoredAuthority =
    patchAuth.status === 200 &&
    patchAuth.json?.value?.status === "DRAFT" &&
    patchAuth.json?.value?.title === "Patched Title Safe" &&
    patchAuth.json?.value?.tokenId == null &&
    !patchRejectedExplicit;

  // Matrix G5-14 requires explicit CLIENT_AUTHORITY_REJECTED on POST/PATCH (and versions).
  // Versions intentionally not executed (G5-C). Observed: ignore-not-reject on DRAFT POST/PATCH.
  results["G5-14"] = {
    pass: false,
    disposition: "GAP",
    criterion:
      "Explicit CLIENT_AUTHORITY_REJECTED on DRAFT POST/PATCH (matrix). Versions route has it but is out of B1+B3 scope.",
    observed: {
      post: {
        status: postAuth.status,
        error: postAuth.json?.error ?? null,
        resultingStatus: postAuthValue?.status,
        resultingActorRef: postAuthValue?.actorRef,
        resultingVersion: postAuthValue?.version,
        resultingTokenId: postAuthValue?.tokenId ?? null,
        explicitReject: postRejectedExplicit,
        ignoredServerAuthoritative: postIgnoredAuthority,
      },
      patch: {
        status: patchAuth.status,
        error: patchAuth.json?.error ?? null,
        resultingStatus: patchAuth.json?.value?.status,
        resultingTitle: patchAuth.json?.value?.title,
        explicitReject: patchRejectedExplicit,
        ignoredServerAuthoritative: patchIgnoredAuthority,
      },
    },
    note: "Do not PASS: unauthorized fields were ignored with server-authoritative DRAFT values, not explicitly rejected. Separate CTO decision required.",
  };

  const afterRequests = {
    releases: await prisma.musicRelease.count(),
    media: await prisma.mediaAsset.count(),
  };
  const mediaUnchanged = afterRequests.media === beforeGlobal.media;

  fs.writeFileSync(
    path.join(runDir, "manifest.json"),
    JSON.stringify(
      {
        runId,
        createdAt: new Date().toISOString(),
        dbTarget,
        appOrigin: APP_ORIGIN,
        httpPublishDevActivation: false,
        draftWithoutMediaProof,
        pair: inventory.pair,
        profiles: inventory.profiles,
        releases: inventory.releases,
        works: inventory.works,
        idempotencyKeys: inventory.idempotencyKeys,
        tokenFingerprints: inventory.tokenFingerprints,
        r2Used: false,
      },
      null,
      2,
    ),
    { mode: 0o600 },
  );

  const cleanupReport = await cleanupRun(prisma, inventory);
  const residual = await countRunOwned(prisma, inventory);
  const cleanupVerified =
    residual.releases === 0 &&
    residual.works === 0 &&
    residual.profiles === 0 &&
    residual.sessions === 0;

  const mandatory = ["G5-05", "G5-11", "G5-12"];
  const mandatoryPass = mandatory.every((k) => results[k]?.pass === true) && mediaUnchanged && cleanupVerified;
  const g514Gap = results["G5-14"]?.disposition === "GAP";

  let marker = "MOC_PILOT_002C_D6_G5_B1_B3_BLOCKED";
  if (mandatoryPass && g514Gap) marker = "MOC_PILOT_002C_D6_G5_B1_B3_PARTIAL";
  if (mandatoryPass && results["G5-14"]?.pass === true) {
    marker = "MOC_PILOT_002C_D6_G5_B1_B3_TECHNICAL_PASS";
  }

  const summary = {
    ok: marker !== "MOC_PILOT_002C_D6_G5_B1_B3_BLOCKED",
    marker,
    authorization: "MOC_PILOT_002C_D6_G5_B1_B3_IMPLEMENTATION_AUTHORIZED",
    preserves: [
      "MOC_PILOT_002C_D6_G4_ACCEPTED_DEV",
      "MOC_PILOT_002C_D6_G5_A_HARNESS_PASS",
      "MOC_PILOT_002C_D6_G5_A1_AUTHZ_PASS",
    ],
    doesNotEmit: "MOC_PILOT_002C_D6_G5_B_MULTIARTIST_PASS",
    runId,
    runDir,
    dbTarget,
    appOrigin: APP_ORIGIN,
    routes: [
      "PUT /api/artist/profile",
      "GET /api/releases",
      "POST /api/releases",
      "GET /api/releases/:id",
      "PATCH /api/releases/:id",
    ],
    draftWithoutMediaProof,
    httpPublishDevActivation: false,
    r2Used: false,
    mediaUnchanged,
    counts: { beforeGlobal, afterRequests, residual },
    results,
    cleanupReport,
    cleanupVerified,
  };

  fs.writeFileSync(path.join(runDir, "results.json"), JSON.stringify(summary, null, 2), {
    mode: 0o600,
  });
  try {
    fs.rmSync(path.join(runDir, "secrets.json"), { force: true });
  } catch {
    /* ignore */
  }

  console.log(JSON.stringify(summary, null, 2));
  process.exit(marker === "MOC_PILOT_002C_D6_G5_B1_B3_BLOCKED" ? 2 : 0);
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
