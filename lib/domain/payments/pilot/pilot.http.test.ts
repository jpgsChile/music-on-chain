import { createHmac } from "node:crypto";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { privateKeyToAccount } from "viem/accounts";
import { LOCAL_BENEFICIARY_B_KEY, LOCAL_BENEFICIARY_KEY } from "@/lib/domain/economics/execution/base/localChain";
import { GET as getAudio } from "@/app/api/content/audio/route";
import { GET as getLibrary } from "@/app/api/pilot/library/route";
import { POST as postPurchase } from "@/app/api/pilot/local-purchase/route";
import { GET as getHarness } from "@/app/pilot/local/route";
import { revokePilotAudioJti } from "./audioRevocation";
import { decideContentGrant, issueCapability } from "./contentAccess";
import { rememberLocalPublication } from "./publication";
import { evaluatePilotRecognition } from "./recognition";

const SECRET = "ephemeral-001a-secret-do-not-leak";
const ACTOR = "moc:actor:pilot-local-fan";
const OTHER = "moc:actor:pilot-other-fan";
const ASSET = "cleaver-track-1";

describe("pilot application audio and local purchase", () => {
  const previous = {
    secret: process.env.MOC_CONTENT_URL_SECRET,
    local: process.env.MOC_PILOT_LOCAL_EVM,
  };

  beforeAll(() => {
    process.env.MOC_CONTENT_URL_SECRET = SECRET;
    process.env.MOC_PILOT_LOCAL_EVM = "1";
  });

  afterAll(() => {
    restore("MOC_CONTENT_URL_SECRET", previous.secret);
    restore("MOC_PILOT_LOCAL_EVM", previous.local);
  });

  it("fails closed without the content secret and does not echo it", async () => {
    delete process.env.MOC_CONTENT_URL_SECRET;
    const response = await getAudio(audioRequest(capability("granted"), ACTOR, ASSET));
    expect(response.status).toBe(503);
    expect(await response.text()).not.toContain(SECRET);
    process.env.MOC_CONTENT_URL_SECRET = SECRET;
  });

  it("streams an authorized range and rejects the other cases", async () => {
    const token = capability("granted");
    const authorized = await getAudio(audioRequest(token, ACTOR, ASSET, { range: "bytes=0-3" }));
    expect(authorized.status).toBe(206);
    expect(authorized.headers.get("content-type")).toBe("audio/wav");
    expect(authorized.headers.get("cache-control")).toContain("no-store");
    expect(Buffer.from(await authorized.arrayBuffer()).toString("utf8")).toBe("RIFF");
    expect(headerBlob(authorized)).not.toContain(SECRET);

    const otherFan = await getAudio(audioRequest(token, OTHER, ASSET));
    expect(otherFan.status).toBe(403);
    expect(await otherFan.json()).toMatchObject({ error: "ACTOR_MISMATCH" });

    const otherAsset = await getAudio(audioRequest(token, ACTOR, "cleaver-track-2"));
    expect(otherAsset.status).toBe(403);
    expect(await otherAsset.json()).toMatchObject({ error: "ASSET_MISMATCH" });

    const expired = await getAudio(audioRequest(capability("granted", -5_000), ACTOR, ASSET));
    expect(expired.status).toBe(403);
    expect(await expired.json()).toMatchObject({ error: "URL_EXPIRED" });

    const revokedToken = capability("granted");
    const jti = JSON.parse(Buffer.from(revokedToken.split(".")[0] ?? "", "base64url").toString("utf8")).jti as string;
    revokePilotAudioJti(jti);
    const revoked = await getAudio(audioRequest(revokedToken, ACTOR, ASSET));
    expect(revoked.status).toBe(403);
    expect(await revoked.json()).toMatchObject({ error: "REVOKED" });

    const missing = await getAudio(audioRequest(testAssetToken(), ACTOR, "test-asset:gone"));
    expect(missing.status).toBe(404);

    const tampered = `${token.slice(0, -1)}${token.endsWith("a") ? "b" : "a"}`;
    const manipulated = await getAudio(audioRequest(tampered, ACTOR, ASSET));
    expect(manipulated.status).toBe(403);

    const unsatisfiable = await getAudio(audioRequest(token, ACTOR, ASSET, { range: "bytes=999999999-999999999" }));
    expect(unsatisfiable.status).toBe(416);
  });

  it("does not grant audio from a simulated recognition plane", () => {
    const grant = decideContentGrant({
      orderRef: "sim-order",
      actorRef: ACTOR,
      assetId: ASSET,
      recognition: evaluatePilotRecognition({
        execution: "NONE",
        finality: "NONE",
        economics: "NONE",
      }),
    });
    expect(grant.status).toBe("withheld");
    expect(() => issueCapability({ grant, secret: SECRET, nowMs: Date.now() })).toThrow("GRANT_NOT_ISSUED");
  });

  it("keeps public previews short", () => {
    const dir = path.resolve(process.cwd(), "public/assets");
    const wavs: string[] = [];
    const walk = (current: string) => {
      for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
        const full = path.join(current, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith(".wav")) wavs.push(full);
      }
    };
    walk(dir);
    expect(wavs.length).toBeGreaterThan(0);
    for (const file of wavs) {
      expect(file.includes("-preview.wav")).toBe(true);
      const duration = Number(
        execFileSync(
          "ffprobe",
          ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file],
          { encoding: "utf8" },
        ),
      );
      expect(duration).toBeGreaterThan(1);
      expect(duration).toBeLessThan(13);
    }
  });

  it("refuses a shared-network purchase and serves the local harness only on localhost", async () => {
    const sepolia = await postPurchase(
      new NextRequest("http://localhost/api/pilot/local-purchase", {
        method: "POST",
        headers: { host: "localhost:3000", "content-type": "application/json" },
        body: JSON.stringify({
          buyerActorRef: ACTOR,
          idempotencyKey: "sepolia-rejected",
          releaseId: "local-reference-cleaver-audio",
          chainId: 84532,
        }),
      }),
    );
    expect(sepolia.status).toBe(403);
    expect(await sepolia.json()).toMatchObject({ error: "CHAIN_FORBIDDEN", fundingVerified: false });

    const remote = await getHarness(new NextRequest("http://example.test/pilot/local", { headers: { host: "example.test" } }));
    expect(remote.status).toBe(403);

    process.env.MOC_PILOT_LOCAL_EVM = "0";
    const disabled = await postPurchase(
      new NextRequest("http://127.0.0.1/api/pilot/local-purchase", {
        method: "POST",
        headers: { host: "127.0.0.1:3000", "content-type": "application/json" },
        body: JSON.stringify({
          buyerActorRef: ACTOR,
          idempotencyKey: "disabled",
          releaseId: "local-reference-cleaver-audio",
        }),
      }),
    );
    expect(disabled.status).toBe(503);
    process.env.MOC_PILOT_LOCAL_EVM = "1";
  });

  it("runs the local atomic purchase through the application route and plays the master", async () => {
    const response = await postPurchase(
      new NextRequest("http://127.0.0.1/api/pilot/local-purchase", {
        method: "POST",
        headers: { host: "127.0.0.1:3000", "content-type": "application/json" },
        body: JSON.stringify({
          buyerActorRef: ACTOR,
          idempotencyKey: "app-e2e-1",
          releaseId: "local-reference-cleaver-audio",
          priceMinor: "1",
        }),
      }),
    );
    expect(response.status).toBe(400);
    expect(await response.json()).toMatchObject({ error: "BROWSER_ECONOMICS_FORBIDDEN" });

    const purchase = await postPurchase(
      new NextRequest("http://127.0.0.1/api/pilot/local-purchase", {
        method: "POST",
        headers: { host: "127.0.0.1:3000", "content-type": "application/json" },
        body: JSON.stringify({
          buyerActorRef: ACTOR,
          idempotencyKey: "app-e2e-2",
          releaseId: "local-reference-cleaver-audio",
        }),
      }),
    );
    expect(purchase.status).toBe(200);
    const body = await purchase.json();
    expect(JSON.stringify(body)).not.toContain(SECRET);
    expect(body.scope).toBe("LOCAL_EVM_VERIFIED");
    expect(body.baseSepoliaVerified).toBe(false);
    expect(body.fundingVerified).toBe(false);
    expect(body.accountingRecognized).toBe(false);
    expect(body.cleaverRightsAsserted).toBe(false);
    expect(body.mocFee).toBe("100000");
    expect(body.creativePool).toBe("900000");
    expect(body.recognition.accounting).not.toBe("ACCOUNTING_RECOGNIZED");
    expect(body.audio.actorRef).toBe(ACTOR);

    const audio = await getAudio(audioRequest(body.audio.token, ACTOR, body.audio.assetId, { range: "bytes=0-11" }));
    expect(audio.status).toBe(206);
    expect(Buffer.from(await audio.arrayBuffer()).subarray(0, 4).toString("utf8")).toBe("RIFF");

    const library = await getLibrary(
      new NextRequest(`http://127.0.0.1/api/pilot/library?actorRef=${encodeURIComponent(ACTOR)}`, {
        headers: { host: "127.0.0.1:3000" },
      }),
    );
    const shelf = await library.json();
    expect(library.status).toBe(200);
    expect(shelf.items).toHaveLength(1);
    expect(shelf.baseSepoliaVerified).toBe(false);
    expect(JSON.stringify(shelf)).not.toContain(SECRET);
    const shelfAudio = await getAudio(
      audioRequest(shelf.items[0].token, ACTOR, shelf.items[0].assetId, { range: "bytes=0-3" }),
    );
    expect(shelfAudio.status).toBe(206);

    const otherShelf = await getLibrary(
      new NextRequest(`http://127.0.0.1/api/pilot/library?actorRef=${encodeURIComponent(OTHER)}`, {
        headers: { host: "127.0.0.1:3000" },
      }),
    );
    expect((await otherShelf.json()).items).toEqual([]);

    const harness = await getHarness(
      new NextRequest("http://127.0.0.1/pilot/local", { headers: { host: "127.0.0.1:3000" } }),
    );
    const html = await harness.text();
    expect(harness.status).toBe(200);
    expect(html).toContain("TESTNET");
    expect(html).toContain("No es una compra con dinero real.");
    expect(html).not.toContain(SECRET);
  }, 180_000);

  it("buys a registered publication and refuses an unpublished id", async () => {
    const missing = await postPurchase(
      new NextRequest("http://127.0.0.1/api/pilot/local-purchase", {
        method: "POST",
        headers: { host: "127.0.0.1:3000", "content-type": "application/json" },
        body: JSON.stringify({
          buyerActorRef: ACTOR,
          idempotencyKey: "pub-missing",
          releaseId: "pub-missing",
        }),
      }),
    );
    expect(missing.status).toBe(400);
    expect(await missing.json()).toMatchObject({ error: "RELEASE_UNKNOWN", fundingVerified: false });

    rememberLocalPublication({
      releaseId: "pub-norte-local",
      workId: "work-norte",
      bandId: "banda-norte",
      title: "Tema sintético",
      artistActorRef: "moc:actor:pilot-banda-norte",
      priceUsdc: 1,
      protectedAssetId: "cleaver-track-1",
      treasuryActorRef: "moc:actor:pilot-treasury",
      treasuryWallet: privateKeyToAccount(LOCAL_BENEFICIARY_B_KEY).address,
      participants: [
        {
          actorRef: "moc:actor:pilot-banda-norte",
          revenueSharePercent: 100,
          wallet: privateKeyToAccount(LOCAL_BENEFICIARY_KEY).address,
          invite: { acceptedAt: "2026-10-29T00:00:00.000Z", consentPayloadHash: "consent-norte" },
        },
      ],
    });
    const purchase = await postPurchase(
      new NextRequest("http://127.0.0.1/api/pilot/local-purchase", {
        method: "POST",
        headers: { host: "127.0.0.1:3000", "content-type": "application/json" },
        body: JSON.stringify({
          buyerActorRef: ACTOR,
          idempotencyKey: "pub-norte-1",
          releaseId: "pub-norte-local",
        }),
      }),
    );
    const body = await purchase.json();
    expect(purchase.status).toBe(200);
    expect(body.cleaverRightsAsserted).toBe(false);
    expect(body.mocFee).toBe("100000");
    expect(body.creativePool).toBe("900000");
    expect(body.fundingVerified).toBe(false);
  }, 180_000);
});

function capability(status: "granted", ttlMs = 60_000): string {
  const recognition = evaluatePilotRecognition({
    execution: "EXECUTION_VALIDATED",
    finality: "FINALITY_CONFIRMED",
    economics: "ECONOMIC_MATCHED",
  });
  const grant = decideContentGrant({
    orderRef: "order-http",
    actorRef: ACTOR,
    assetId: ASSET,
    recognition,
    grantId: "grant-http",
  });
  expect(grant.status).toBe(status);
  return issueCapability({ grant, secret: SECRET, nowMs: Date.now(), ttlMs });
}

function testAssetToken(): string {
  const payload = Buffer.from(
    JSON.stringify({
      jti: "jti-missing",
      grantId: "grant-missing",
      orderRef: "order-missing",
      actorRef: ACTOR,
      assetId: "test-asset:gone",
      exp: Date.now() + 60_000,
    }),
    "utf8",
  ).toString("base64url");
  const mac = createHmac("sha256", SECRET).update(payload).digest("base64url");
  return `${payload}.${mac}`;
}

function audioRequest(token: string, actorRef: string, assetId: string, headers?: Record<string, string>) {
  const url = `http://127.0.0.1/api/content/audio?token=${encodeURIComponent(token)}&assetId=${encodeURIComponent(assetId)}&actorRef=${encodeURIComponent(actorRef)}`;
  return new NextRequest(url, { headers });
}

function headerBlob(response: Response): string {
  return [...response.headers.entries()].map(([key, value]) => `${key}:${value}`).join("\n");
}

function restore(name: "MOC_CONTENT_URL_SECRET" | "MOC_PILOT_LOCAL_EVM", value: string | undefined) {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}
