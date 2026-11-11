/**
 * Live R2 DEV verification for D6-G3 read grants.
 * Runs only when R2_* env is present, bucket moc-media-dev, MOC_R2_LIVE_TEST=1.
 * Never logs secrets or full presigned URLs.
 */

import { createHash, randomBytes } from "node:crypto";
import { readFileSync, existsSync } from "node:fs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createR2MediaStorage, loadR2Config } from "@/lib/adapters/media/r2";
import { issuePreviewReadGrant } from "@/lib/domain/media/accessService";
import { createMediaUploadIntent, completeMediaUpload } from "@/lib/domain/media/uploadService";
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

function redactHost(url: string) {
  try {
    return new URL(url).host;
  } catch {
    return "(invalid)";
  }
}

describe.skipIf(!liveEnabled)("R2 DEV live — D6-G3", { timeout: 120_000 }, () => {
  let prisma: PrismaClient;
  let actorRef: string;
  let profileId: string;
  const createdIds: string[] = [];

  beforeAll(async () => {
    prisma = getPrisma();
    installPrismaClient(prisma);
    const suffix = randomBytes(3).toString("hex");
    actorRef = `actor_g3_${suffix}`;
    profileId = `profile_g3_${suffix}`;
    await prisma.actor.create({ data: { actorRef } });
    await prisma.artistProfile.create({
      data: { id: profileId, actorRef, artisticName: "G3 Live" },
    });
  });

  afterAll(async () => {
    if (createdIds.length) {
      await prisma.mediaAsset.updateMany({
        where: { id: { in: createdIds } },
        data: { uploadStatus: "DELETED", deletedAt: new Date() },
      });
    }
  });

  it("issues PREVIEW read grant; authorized GET works; anonymous denied; Range probed", async () => {
    const cfg = loadR2Config();
    if (!cfg.ok) throw new Error("R2_NOT_CONFIGURED");
    const port = createR2MediaStorage(cfg.config);
    // Minimal valid-ish MPEG frame bytes (synthetic — not commercial audio)
    const bytes = Buffer.from([
      0xff, 0xfb, 0x90, 0x00, ...randomBytes(256),
    ]);
    const digest = sha256(bytes);
    const { asset, grant } = await createMediaUploadIntent(
      {
        artistProfileId: profileId,
        actorRef,
        mediaKind: "PREVIEW",
        contentType: "audio/mpeg",
        sizeBytes: bytes.length,
        sha256Hex: digest,
      },
      port,
      prisma,
    );
    createdIds.push(asset.id);
    const putUrl = grant.transport.mode === "presigned_put" ? grant.transport.url : "";
    const putHeaders = grant.transport.mode === "presigned_put" ? grant.transport.headers : {};
    expect(
      (await fetch(putUrl, { method: "PUT", headers: putHeaders, body: new Uint8Array(bytes) }))
        .ok,
    ).toBe(true);
    await completeMediaUpload(
      { mediaAssetId: asset.id, artistProfileId: profileId, actorRef },
      port,
      prisma,
    );

    const t0 = performance.now();
    const read = await issuePreviewReadGrant({
      authorizedArtistProfileId: profileId,
      mediaAssetId: asset.id,
      storage: port,
      client: prisma,
      ttlSeconds: 60,
    });
    const grantMs = Math.round(performance.now() - t0);
    expect(read.contentType).toMatch(/audio\//);
    console.log("G3_GRANT_MS=", grantMs, "HOST=", redactHost(read.url));

    const getRes = await fetch(read.url, { method: "GET" });
    expect(getRes.ok).toBe(true);
    const body = Buffer.from(await getRes.arrayBuffer());
    expect(sha256(body)).toBe(digest);

    const rangeRes = await fetch(read.url, {
      method: "GET",
      headers: { Range: "bytes=0-15" },
    });
    console.log(
      "G3_RANGE_STATUS=",
      rangeRes.status,
      "accept_ranges=",
      rangeRes.headers.get("accept-ranges"),
      "content_range=",
      rangeRes.headers.get("content-range") ? "present" : "absent",
    );
    // Document actual R2 behavior — 206 preferred; 200 also acceptable for short objects.
    expect([200, 206]).toContain(rangeRes.status);

    const anon = await fetch(
      `${cfg.config.endpoint}/${cfg.config.bucket}/${grant.objectKey}`,
      { method: "GET" },
    );
    expect(anon.ok).toBe(false);

    // MASTER must not get a playback grant
    const masterBytes = Buffer.from("g3-master-synthetic");
    const masterSha = sha256(masterBytes);
    const master = await createMediaUploadIntent(
      {
        artistProfileId: profileId,
        actorRef,
        mediaKind: "MASTER",
        contentType: "audio/wav",
        sizeBytes: masterBytes.length,
        sha256Hex: masterSha,
      },
      port,
      prisma,
    );
    createdIds.push(master.asset.id);
    const mPut = master.grant.transport.mode === "presigned_put" ? master.grant.transport.url : "";
    const mHeaders =
      master.grant.transport.mode === "presigned_put" ? master.grant.transport.headers : {};
    expect(
      (
        await fetch(mPut, {
          method: "PUT",
          headers: mHeaders,
          body: new Uint8Array(masterBytes),
        })
      ).ok,
    ).toBe(true);
    await completeMediaUpload(
      { mediaAssetId: master.asset.id, artistProfileId: profileId, actorRef },
      port,
      prisma,
    );
    await expect(
      issuePreviewReadGrant({
        authorizedArtistProfileId: profileId,
        mediaAssetId: master.asset.id,
        storage: port,
        client: prisma,
      }),
    ).rejects.toMatchObject({ code: "MEDIA_NOT_FOUND" });
  });
});

describe("R2 G3 live gate meta", () => {
  it("reports whether live suite was enabled", () => {
    console.log(
      liveEnabled ? "G3_LIVE_SUITE_ENABLED" : "G3_LIVE_SUITE_SKIPPED",
    );
    expect(true).toBe(true);
  });
});
