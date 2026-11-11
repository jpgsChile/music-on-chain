/**
 * Live R2 DEV verification. Runs only when R2_* env is present,
 * bucket is moc-media-dev, and MOC_R2_LIVE_TEST=1.
 * Never logs secrets or full presigned URLs.
 */

import { createHash, randomBytes } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { issueActorSession } from "@/lib/auth/actorSession";
import { createR2MediaStorage, loadR2Config } from "@/lib/adapters/media/r2";
import {
  completeMediaUpload,
  createMediaUploadIntent,
} from "@/lib/domain/media/uploadService";
import { MediaDomainError } from "@/lib/domain/media/errors";
import { POST as intentPost } from "@/app/api/media/upload/intent/route";
import { POST as completePost } from "@/app/api/media/upload/complete/route";
import { getPrisma, installPrismaClient } from "@/lib/db";

function loadDotEnvLocal() {
  const path = ".env.local";
  if (!existsSync(path)) return;
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const s = line.trim();
    if (!s || s.startsWith("#") || !s.includes("=")) continue;
    const i = s.indexOf("=");
    const k = s.slice(0, i).trim();
    let v = s.slice(i + 1).trim();
    while (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1).trim();
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

loadDotEnvLocal();

const cfgProbe = loadR2Config();
const liveEnabled =
  process.env.MOC_R2_LIVE_TEST === "1" &&
  cfgProbe.ok &&
  process.env.R2_BUCKET === "moc-media-dev";

function sha256(buf: Buffer) {
  return createHash("sha256").update(buf).digest("hex");
}

function redactUrl(url: string) {
  try {
    const u = new URL(url);
    return `${u.protocol}//${u.host}/…(redacted)`;
  } catch {
    return "(invalid-url-redacted)";
  }
}

describe.skipIf(!liveEnabled)("R2 DEV live — D6-G2", { timeout: 180_000 }, () => {
  let prisma: PrismaClient;
  let actorA: string;
  let actorB: string;
  let profileA: string;
  let profileB: string;
  let tokenA: string;
  let tokenB: string;
  const createdAssetIds: string[] = [];
  const createdKeys: string[] = [];
  const metrics: Array<Record<string, string | number | boolean>> = [];

  beforeAll(async () => {
    prisma = getPrisma();
    installPrismaClient(prisma);
    actorA = `actor_live_a_${randomBytes(3).toString("hex")}`;
    actorB = `actor_live_b_${randomBytes(3).toString("hex")}`;
    profileA = `profile_live_a_${randomBytes(3).toString("hex")}`;
    profileB = `profile_live_b_${randomBytes(3).toString("hex")}`;

    await prisma.actor.create({ data: { actorRef: actorA } });
    await prisma.actor.create({ data: { actorRef: actorB } });
    await prisma.artistProfile.create({
      data: { id: profileA, actorRef: actorA, artisticName: "Live R2 A" },
    });
    await prisma.artistProfile.create({
      data: { id: profileB, actorRef: actorB, artisticName: "Live R2 B" },
    });
    await prisma.identityBinding.create({
      data: {
        issuer: "privy",
        subject: `did:privy:live-a-${actorA}`,
        actorRef: actorA,
        status: "VIGENTE",
      },
    });
    await prisma.identityBinding.create({
      data: {
        issuer: "privy",
        subject: `did:privy:live-b-${actorB}`,
        actorRef: actorB,
        status: "VIGENTE",
      },
    });
    tokenA = (
      await issueActorSession(
        { actorRef: actorA, issuer: "privy", subject: `did:privy:live-a-${actorA}` },
        prisma,
      )
    ).token;
    tokenB = (
      await issueActorSession(
        { actorRef: actorB, issuer: "privy", subject: `did:privy:live-b-${actorB}` },
        prisma,
      )
    ).token;
  });

  afterAll(async () => {
    if (createdAssetIds.length) {
      await prisma.mediaAsset.updateMany({
        where: { id: { in: createdAssetIds } },
        data: { uploadStatus: "DELETED", deletedAt: new Date() },
      });
    }
    console.log(
      "LIVE_CLEANUP_SOFT_DELETED=",
      createdAssetIds.length,
      "KEYS_COUNT=",
      createdKeys.length,
    );
    console.log("LIVE_METRICS_JSON=", JSON.stringify(metrics));
  });

  async function uploadKind(
    kind: "COVER" | "PREVIEW" | "MASTER",
    bytes: Buffer,
    contentType: string,
  ) {
    const cfg = loadR2Config();
    if (!cfg.ok) throw new Error("R2_NOT_CONFIGURED");
    const digest = sha256(bytes);
    const heap0 = process.memoryUsage().heapUsed;
    const t0 = performance.now();

    const intentReq = new NextRequest("http://localhost:3000/api/media/upload/intent", {
      method: "POST",
      headers: {
        authorization: `Bearer ${tokenA}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        artistProfileId: profileA,
        mediaKind: kind,
        contentType,
        sizeBytes: bytes.length,
        sha256Hex: digest,
        idempotencyKey: `live-${kind}-${Date.now()}-${randomBytes(2).toString("hex")}`,
      }),
    });
    const intentRes = await intentPost(intentReq);
    const intentJson = (await intentRes.json()) as {
      ok?: boolean;
      error?: string;
      mediaAssetId?: string;
      uploadStatus?: string;
      grant?: {
        objectKey: string;
        transport: { mode: string; url: string; headers: Record<string, string> };
      };
    };
    expect(intentRes.status, JSON.stringify({ status: intentRes.status, error: intentJson.error })).toBe(
      200,
    );
    expect(intentJson.ok).toBe(true);
    expect(intentJson.uploadStatus).toBe("PENDING");
    const mediaAssetId = intentJson.mediaAssetId!;
    const objectKey = intentJson.grant!.objectKey;
    const putUrl = intentJson.grant!.transport.url;
    const putHeaders = intentJson.grant!.transport.headers;
    createdAssetIds.push(mediaAssetId);
    createdKeys.push(objectKey);
    console.log("LIVE_PUT_TARGET=", redactUrl(putUrl), "kind=", kind, "bytes=", bytes.length);

    const tPut0 = performance.now();
    const putRes = await fetch(putUrl, {
      method: "PUT",
      headers: putHeaders,
      body: new Uint8Array(bytes),
    });
    const tPut1 = performance.now();
    expect(putRes.ok, `PUT status ${putRes.status}`).toBe(true);

    const tComplete0 = performance.now();
    const completeReq = new NextRequest("http://localhost:3000/api/media/upload/complete", {
      method: "POST",
      headers: {
        authorization: `Bearer ${tokenA}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        artistProfileId: profileA,
        mediaAssetId,
      }),
    });
    const completeRes = await completePost(completeReq);
    const completeJson = (await completeRes.json()) as {
      ok?: boolean;
      uploadStatus?: string;
      verifiedSha256?: string | null;
      error?: string;
    };
    const tComplete1 = performance.now();
    expect(
      completeRes.status,
      JSON.stringify({ status: completeRes.status, error: completeJson.error }),
    ).toBe(200);
    expect(completeJson.uploadStatus).toBe("READY");
    expect(completeJson.verifiedSha256).toBe(digest);

    const row = await prisma.mediaAsset.findUnique({ where: { id: mediaAssetId } });
    expect(row?.uploadStatus).toBe("READY");
    expect(row?.artistProfileId).toBe(profileA);

    const publicProbe = await fetch(
      `${cfg.config.endpoint}/${cfg.config.bucket}/${objectKey}`,
      { method: "GET" },
    );
    expect(publicProbe.ok).toBe(false);

    metrics.push({
      kind,
      sizeBytes: bytes.length,
      putMs: Math.round(tPut1 - tPut0),
      completeMs: Math.round(tComplete1 - tComplete0),
      totalMs: Math.round(tComplete1 - t0),
      heapDeltaKb: Math.round((process.memoryUsage().heapUsed - heap0) / 1024),
      ready: true,
      publicDenied: !publicProbe.ok,
      publicStatus: publicProbe.status,
    });

    return { mediaAssetId, objectKey, digest };
  }

  it("uploads COVER / PREVIEW / MASTER synthetics via HTTP intent+complete", async () => {
    await uploadKind("COVER", Buffer.from("live-synthetic-cover-png-v1"), "image/png");
    await uploadKind(
      "PREVIEW",
      Buffer.from("live-synthetic-preview-audio-v1"),
      "audio/mpeg",
    );
    const mid = Buffer.alloc(256 * 1024, 7);
    await uploadKind("MASTER", mid, "audio/wav");
  });

  it("denies cross-profile complete", async () => {
    const cfg = loadR2Config();
    if (!cfg.ok) throw new Error("R2_NOT_CONFIGURED");
    const port = createR2MediaStorage(cfg.config);
    const bytes = Buffer.from("cross-profile-bytes");
    const digest = sha256(bytes);
    const { asset, grant } = await createMediaUploadIntent(
      {
        artistProfileId: profileA,
        actorRef: actorA,
        mediaKind: "COVER",
        contentType: "image/png",
        sizeBytes: bytes.length,
        sha256Hex: digest,
      },
      port,
      prisma,
    );
    createdAssetIds.push(asset.id);
    createdKeys.push(grant.objectKey);
    const putUrl = grant.transport.mode === "presigned_put" ? grant.transport.url : "";
    const headers = grant.transport.mode === "presigned_put" ? grant.transport.headers : {};
    expect(
      (await fetch(putUrl, { method: "PUT", headers, body: new Uint8Array(bytes) })).ok,
    ).toBe(true);

    const req = new NextRequest("http://localhost:3000/api/media/upload/complete", {
      method: "POST",
      headers: {
        authorization: `Bearer ${tokenB}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        artistProfileId: profileB,
        mediaAssetId: asset.id,
      }),
    });
    const res = await completePost(req);
    expect(res.status).toBeGreaterThanOrEqual(403);
    const row = await prisma.mediaAsset.findUnique({ where: { id: asset.id } });
    expect(row?.uploadStatus).not.toBe("READY");
  });

  it("CORS preflight allows localhost:3000 Origin for PUT", async () => {
    const cfg = loadR2Config();
    if (!cfg.ok) throw new Error("R2_NOT_CONFIGURED");
    const port = createR2MediaStorage(cfg.config);
    const bytes = Buffer.from("cors-probe");
    const digest = sha256(bytes);
    const { asset, grant } = await createMediaUploadIntent(
      {
        artistProfileId: profileA,
        actorRef: actorA,
        mediaKind: "COVER",
        contentType: "image/png",
        sizeBytes: bytes.length,
        sha256Hex: digest,
      },
      port,
      prisma,
    );
    createdAssetIds.push(asset.id);
    createdKeys.push(grant.objectKey);
    const putUrl = grant.transport.mode === "presigned_put" ? grant.transport.url : "";
    const preflight = await fetch(putUrl, {
      method: "OPTIONS",
      headers: {
        Origin: "http://localhost:3000",
        "Access-Control-Request-Method": "PUT",
        "Access-Control-Request-Headers": "content-type,content-length",
      },
    });
    const allowOrigin = preflight.headers.get("access-control-allow-origin");
    const allowMethods = preflight.headers.get("access-control-allow-methods") ?? "";
    const corsOk =
      (allowOrigin === "http://localhost:3000" || allowOrigin === "*") &&
      /PUT/i.test(allowMethods);
    console.log(
      "CORS_PREFLIGHT_STATUS=",
      preflight.status,
      "allow_origin=",
      allowOrigin,
      "allow_methods_has_PUT=",
      /PUT/i.test(allowMethods),
      "CORS_VERIFIED=",
      corsOk,
    );
    // Object-scoped R2 token cannot Get/PutBucketCors (AccessDenied). Dashboard CORS must return ACAO.
    // Until then browser PUT from localhost:3000 remains unverified — blocks D6_G2_PASS.
    expect(corsOk).toBe(true);
  });

  it("wrong hash yields FAILED and not READY", async () => {
    const cfg = loadR2Config();
    if (!cfg.ok) throw new Error("R2_NOT_CONFIGURED");
    const port = createR2MediaStorage(cfg.config);
    const bytes = Buffer.from("hash-mismatch-bytes");
    const wrong = sha256(Buffer.from("other"));
    const { asset, grant } = await createMediaUploadIntent(
      {
        artistProfileId: profileA,
        actorRef: actorA,
        mediaKind: "COVER",
        contentType: "image/jpeg",
        sizeBytes: bytes.length,
        sha256Hex: wrong,
      },
      port,
      prisma,
    );
    createdAssetIds.push(asset.id);
    createdKeys.push(grant.objectKey);
    const putUrl = grant.transport.mode === "presigned_put" ? grant.transport.url : "";
    const headers = grant.transport.mode === "presigned_put" ? grant.transport.headers : {};
    expect(
      (await fetch(putUrl, { method: "PUT", headers, body: new Uint8Array(bytes) })).ok,
    ).toBe(true);

    await expect(
      completeMediaUpload(
        { mediaAssetId: asset.id, artistProfileId: profileA, actorRef: actorA },
        port,
        prisma,
      ),
    ).rejects.toBeInstanceOf(MediaDomainError);

    const row = await prisma.mediaAsset.findUnique({ where: { id: asset.id } });
    expect(row?.uploadStatus).toBe("FAILED");
  });

  it("complete is idempotent once READY", async () => {
    const first = await uploadKind(
      "COVER",
      Buffer.from("idempotent-cover-bytes"),
      "image/png",
    );
    const req = new NextRequest("http://localhost:3000/api/media/upload/complete", {
      method: "POST",
      headers: {
        authorization: `Bearer ${tokenA}`,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        artistProfileId: profileA,
        mediaAssetId: first.mediaAssetId,
      }),
    });
    const res = await completePost(req);
    const json = (await res.json()) as { ok?: boolean; uploadStatus?: string };
    expect(res.status).toBe(200);
    expect(json.uploadStatus).toBe("READY");
  });

  it("unauthenticated intent is rejected", async () => {
    const req = new NextRequest("http://localhost:3000/api/media/upload/intent", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        artistProfileId: profileA,
        mediaKind: "COVER",
        contentType: "image/png",
        sizeBytes: 10,
        sha256Hex: "a".repeat(64),
      }),
    });
    const res = await intentPost(req);
    expect(res.status).toBe(401);
  });
});

describe("R2 live gate meta", () => {
  it("reports whether live suite was enabled", () => {
    if (!liveEnabled) {
      console.log("LIVE_SUITE_SKIPPED reason=MOC_R2_LIVE_TEST!=1_or_bucket_mismatch_or_missing_env");
    } else {
      console.log("LIVE_SUITE_ENABLED bucket=moc-media-dev");
    }
    expect(true).toBe(true);
  });
});
