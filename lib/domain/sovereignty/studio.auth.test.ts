import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { GET, POST } from "@/app/api/studio/sovereignty/route";
import { issueActorSession } from "@/lib/auth/actorSession";
import { PRIVY_ISSUER } from "@/lib/c-bind/fromPrivy";
import { createPrismaCBindStore } from "@/lib/c-bind/prismaStore";
import { provisionThenBind } from "@/lib/c-bind/session";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { resetStudioRateLimit } from "./rateLimit";

const PROOF = { sufficient: true as const };

async function bind(client: PrismaClient, subject: string) {
  const result = await provisionThenBind(createPrismaCBindStore(client), {
    authSubject: { issuer: PRIVY_ISSUER, subject },
    proof: PROOF,
  });
  if (!result.ok) throw new Error("BIND_FAILED");
  return result.value.actorRef;
}

async function cookie(client: PrismaClient, actorRef: string, subject: string) {
  const issued = await issueActorSession({ actorRef, issuer: PRIVY_ISSUER, subject }, client);
  return `moc_actor_session=${issued.token}`;
}

function post(url: string, actorCookie: string, body: unknown, origin?: string) {
  const headers: Record<string, string> = { cookie: actorCookie, "content-type": "application/json" };
  if (origin) headers.origin = origin;
  return new NextRequest(url, { method: "POST", headers, body: JSON.stringify(body) });
}

describe("studio sovereignty routes", () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    resetStudioRateLimit();
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
  });

  it("keeps declarations, consent, and export inside the session actor", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const artistSubject = "did:privy:studio-artist";
    const otherSubject = "did:privy:studio-other";
    const artist = await bind(client, artistSubject);
    const other = await bind(client, otherSubject);
    const artistCookie = await cookie(client, artist, artistSubject);
    const otherCookie = await cookie(client, other, otherSubject);
    const url = "http://localhost/api/studio/sovereignty";

    expect((await GET(new NextRequest(url))).status).toBe(401);

    const declared = await POST(
      post(url, artistCookie, {
        action: "declare",
        objectKind: "music_release",
        objectId: "work-artist",
        kind: "composition",
        statement: "ARTIST-ONLY",
      })
    );
    expect(declared.status).toBe(200);
    const claim = (await declared.json()).value.claim as { id: string; versionHash: string };
    await POST(
      post(url, otherCookie, {
        action: "declare",
        objectKind: "music_release",
        objectId: "work-other",
        kind: "master",
        statement: "SECRET-OTHER",
      })
    );

    const otherView = await GET(new NextRequest(url, { headers: { cookie: otherCookie } }));
    expect(JSON.stringify(await otherView.json())).not.toContain("ARTIST-ONLY");
    const artistView = await GET(new NextRequest(url, { headers: { cookie: artistCookie } }));
    expect(JSON.stringify(await artistView.json())).not.toContain("SECRET-OTHER");

    expect(
      (
        await POST(
          post(url, otherCookie, { action: "consent", claimId: claim.id, payloadHash: claim.versionHash, onBehalfOf: artist })
        )
      ).status
    ).toBe(403);
    expect((await POST(post(url, artistCookie, { action: "declare", actorRef: other, objectKind: "music_release", objectId: "x", kind: "composition", statement: "nope" }))).status).toBe(403);
    expect((await POST(post(url, artistCookie, { action: "invite", claimId: claim.id, parties: [other] }, "https://evil.example"))).status).toBe(403);

    expect((await POST(post(url, artistCookie, { action: "invite", claimId: claim.id, parties: [other] }))).status).toBe(200);
    expect((await POST(post(url, artistCookie, { action: "invite", claimId: claim.id, parties: [artist] }))).status).toBe(409);
    const consent = await POST(post(url, otherCookie, { action: "consent", claimId: claim.id, payloadHash: claim.versionHash }));
    expect(consent.status).toBe(200);
    const replay = await POST(post(url, otherCookie, { action: "consent", claimId: claim.id, payloadHash: claim.versionHash }));
    expect(replay.status).toBe(200);
    expect((await POST(post(url, otherCookie, { action: "consent", claimId: claim.id, payloadHash: "0".repeat(64) }))).status).toBe(409);

    const agreement = await POST(post(url, artistCookie, { action: "agreement", claimIds: [claim.id] }));
    expect(agreement.status).toBe(200);
    const agreementId = (await agreement.json()).value.id as string;
    expect((await POST(post(url, artistCookie, { action: "close", agreementId }))).status).toBe(200);
    expect((await POST(post(url, otherCookie, { action: "close", agreementId }))).status).toBe(200);
    expect((await POST(post(url, otherCookie, { action: "close", agreementId, actorRef: artist }))).status).toBe(403);

    const revenueId = `rev-route-${claim.id}`;
    await client.economicRevenue.create({
      data: {
        id: revenueId,
        originKind: "sale",
        originId: revenueId,
        grossUnits: "424242",
        protocolFeeUnits: "0",
        convenienceFeeUnits: "0",
        netUnits: "424242",
        scale: 6,
        asset: "USDC",
        policyId: "moc-product-fee-v2",
        policyVersion: 2,
        protocolFeeBps: 1000,
        ruleId: "rule",
        occurredAt: new Date("2026-10-12T00:00:00.000Z"),
        entitlements: {
          create: {
            id: `ent-route-${claim.id}`,
            distributionId: `dist-route-${claim.id}`,
            actorRef: artist,
            units: "424242",
            scale: 6,
            asset: "USDC",
            shareBps: 10000,
            sourceKind: "participation",
            status: "recorded",
            createdAt: new Date("2026-10-12T00:00:00.000Z"),
          },
        },
      },
    });
    const dispute = await POST(post(url, artistCookie, { action: "dispute", claimId: claim.id, reason: "Credit contested" }));
    expect(dispute.status).toBe(200);
    expect((await dispute.json()).value.settlementEffect).toBe("NONE");
    const entitlement = await client.economicEntitlement.findUnique({ where: { id: `ent-route-${claim.id}` } });
    expect(entitlement?.units).toBe("424242");

    const exported = await POST(post(url, artistCookie, { action: "export" }));
    expect(exported.status).toBe(200);
    const pack = await exported.json();
    const body = JSON.stringify(pack.value.files);
    expect(body).toContain("ARTIST-ONLY");
    expect(body).not.toContain("SECRET-OTHER");
    expect(body).not.toContain("424242");
    expect(body).not.toContain("priceUsdc");
    expect(body).not.toContain("\"wallets\"");
    expect(body).not.toContain("@");
    expect(pack.value.legalTitle).toBe(false);
    expect(pack.value.trust).toBe("INCLUDED_KEY_IS_NOT_A_TRUST_ANCHOR");
    expect(pack.value.includeAmounts).toBe(false);

    resetStudioRateLimit();
    let status = 0;
    for (let attempt = 0; attempt < 31; attempt += 1) {
      status = (await POST(post(url, artistCookie, { action: "missing" }))).status;
    }
    expect(status).toBe(429);
  });
});
