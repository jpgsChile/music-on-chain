import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { NextRequest } from "next/server";
import pg from "pg";
import { GET, POST } from "@/app/api/studio/sovereignty/route";
import { issueActorSession } from "@/lib/auth/actorSession";
import { PRIVY_ISSUER } from "@/lib/c-bind/fromPrivy";
import { createPrismaCBindStore } from "@/lib/c-bind/prismaStore";
import { provisionThenBind } from "@/lib/c-bind/session";
import { installPrismaClient } from "@/lib/db";
import { createLocalTestKeyProvider, publicKeyHex } from "./keys";
import { resetStudioRateLimit } from "./rateLimit";
import { setStudioExportKeyForTests } from "./studio";
import { writeSovereigntyPackage } from "./export";
import { verifyExportDirectory } from "./verify";
import {
  acquireEphemeralPostgres,
  currentEphemeralPostgresUrl,
  ensureP3Schema,
  releaseEphemeralPostgres,
} from "./p3Postgres";

const PROOF = { sufficient: true as const };
const globalPrisma = globalThis as { prisma?: PrismaClient };

async function bind(client: PrismaClient, subject: string) {
  const result = await provisionThenBind(createPrismaCBindStore(client), {
    authSubject: { issuer: PRIVY_ISSUER, subject },
    proof: PROOF,
  });
  if (!result.ok) throw new Error("BIND_FAILED");
  return result.value.actorRef;
}

async function cookieFor(client: PrismaClient, actorRef: string, subject: string) {
  const issued = await issueActorSession({ actorRef, issuer: PRIVY_ISSUER, subject }, client);
  return `moc_actor_session=${issued.token}`;
}

function call(method: "GET" | "POST", actorCookie: string | null, body?: unknown) {
  const headers: Record<string, string> = {};
  if (actorCookie) headers.cookie = actorCookie;
  if (body) headers["content-type"] = "application/json";
  return new NextRequest("http://localhost/api/studio/sovereignty", {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("authenticated artist journey on ephemeral PostgreSQL", () => {
  let prior: PrismaClient | undefined;
  let pool: pg.Pool | undefined;
  let prisma: PrismaClient | undefined;

  beforeAll(async () => {
    prior = globalPrisma.prisma;
    await acquireEphemeralPostgres();
    await ensureP3Schema();
    pool = new pg.Pool({ connectionString: currentEphemeralPostgresUrl(), max: 4 });
    prisma = new PrismaClient({ adapter: new PrismaPg(pool) });
    installPrismaClient(prisma);
    resetStudioRateLimit();
    setStudioExportKeyForTests(null);
  }, 120_000);

  afterAll(async () => {
    setStudioExportKeyForTests(null);
    installPrismaClient(prior as PrismaClient);
    await prisma?.$disconnect();
    await pool?.end();
    await releaseEphemeralPostgres();
  }, 30_000);

  it("runs artist, collaborators, agreement, dispute, and externally anchored export", async () => {
    const client = prisma!;
    const artistSubject = "did:privy:journey-artist-a";
    const leftSubject = "did:privy:journey-artist-b";
    const rightSubject = "did:privy:journey-artist-c";
    const outsiderSubject = "did:privy:journey-artist-d";
    const artist = await bind(client, artistSubject);
    const left = await bind(client, leftSubject);
    const right = await bind(client, rightSubject);
    const outsider = await bind(client, outsiderSubject);
    const artistCookie = await cookieFor(client, artist, artistSubject);
    const leftCookie = await cookieFor(client, left, leftSubject);
    const rightCookie = await cookieFor(client, right, rightSubject);
    const outsiderCookie = await cookieFor(client, outsider, outsiderSubject);

    const unsigned = await POST(call("POST", null, { action: "declare", actorRef: artist, objectKind: "music_release", objectId: "no-session", kind: "composition", statement: "nope" }));
    expect(unsigned.status).toBe(401);

    const objectId = `journey-${Date.now()}`;
    const declared = await POST(
      call("POST", artistCookie, {
        action: "declare",
        objectKind: "music_release",
        objectId,
        kind: "composition",
        statement: "JOURNEY-WORK",
      })
    );
    expect(declared.status).toBe(200);
    const claim = (await declared.json()).value.claim as { id: string; version: number; versionHash: string; state: string };
    expect(claim.state).toBe("DECLARED");
    expect(claim.version).toBe(1);

    expect((await POST(call("POST", artistCookie, { action: "invite", claimId: claim.id, parties: [left, right] }))).status).toBe(200);

    const leftView = await (await GET(call("GET", leftCookie))).json();
    const rightView = await (await GET(call("GET", rightCookie))).json();
    const leftClaim = leftView.value.claims.find((row: { id: string }) => row.id === claim.id);
    const rightClaim = rightView.value.claims.find((row: { id: string }) => row.id === claim.id);
    expect(leftClaim.versionHash).toBe(claim.versionHash);
    expect(rightClaim.versionHash).toBe(claim.versionHash);
    expect(leftClaim.version).toBe(1);
    expect(rightClaim.statement).toBe("JOURNEY-WORK");

    const opened = await POST(call("POST", artistCookie, { action: "agreement", claimIds: [claim.id] }));
    expect(opened.status).toBe(200);
    const agreementId = (await opened.json()).value.id as string;
    expect((await POST(call("POST", artistCookie, { action: "close", agreementId }))).status).toBe(409);

    expect((await POST(call("POST", leftCookie, { action: "consent", claimId: claim.id, payloadHash: claim.versionHash }))).status).toBe(200);
    expect((await POST(call("POST", artistCookie, { action: "invite", claimId: claim.id, parties: [outsider] }))).status).toBe(409);
    expect((await POST(call("POST", rightCookie, { action: "consent", claimId: claim.id, payloadHash: claim.versionHash }))).status).toBe(200);
    expect((await POST(call("POST", leftCookie, { action: "consent", claimId: claim.id, payloadHash: claim.versionHash }))).status).toBe(200);

    const afterConsent = await (await GET(call("GET", artistCookie))).json();
    const storedClaim = afterConsent.value.claims.find((row: { id: string }) => row.id === claim.id);
    expect(storedClaim.state).toBe("ACCEPTED");
    expect(storedClaim.consents).toHaveLength(2);

    expect((await POST(call("POST", artistCookie, { action: "close", agreementId }))).status).toBe(200);
    const artistAfterClose = await (await GET(call("GET", artistCookie))).json();
    const agreement = artistAfterClose.value.agreements.find((row: { id: string }) => row.id === agreementId);
    expect(agreement.state).toBe("ACCEPTED");
    expect(agreement.legalTitle).toBe(false);

    expect((await POST(call("POST", outsiderCookie, { action: "dispute", claimId: claim.id, reason: "Not my credit" }))).status).toBe(403);
    const dispute = await POST(call("POST", leftCookie, { action: "dispute", claimId: claim.id, reason: "Credit order" }));
    expect(dispute.status).toBe(200);
    expect((await dispute.json()).value.settlementEffect).toBe("NONE");

    const history = await (await GET(call("GET", artistCookie))).json();
    const row = history.value.disputes.find((item: { claimId: string }) => item.claimId === claim.id);
    expect(row.openedBy).toBe(left);
    expect(row.events.length).toBeGreaterThan(0);
    expect(row.events[0].toState).toBe("OPEN");

    await POST(
      call("POST", outsiderCookie, {
        action: "declare",
        objectKind: "music_release",
        objectId: `${objectId}-secret`,
        kind: "master",
        statement: "JOURNEY-SECRET",
      })
    );

    const anchorKey = createLocalTestKeyProvider("moc-journey-anchor");
    const anchor = publicKeyHex(anchorKey.publicKey);
    setStudioExportKeyForTests(anchorKey);
    const exported = await POST(call("POST", artistCookie, { action: "export" }));
    expect(exported.status).toBe(200);
    const pack = await exported.json();
    expect(pack.value.publicKey).toBe(anchor);
    expect(pack.value.trust).toBe("INCLUDED_KEY_IS_NOT_A_TRUST_ANCHOR");
    expect(pack.value.includeAmounts).toBe(false);
    const body = JSON.stringify(pack.value.files);
    expect(body).toContain("JOURNEY-WORK");
    expect(body).toContain("Credit order");
    expect(body).not.toContain("JOURNEY-SECRET");

    const dir = mkdtempSync(path.join(tmpdir(), "moc-journey-"));
    try {
      writeSovereigntyPackage(dir, { actorRef: artist, files: pack.value.files });
      const verified = verifyExportDirectory(dir, anchor);
      expect(verified.ok).toBe(true);
      expect(verified.signature).toBe("VALID_SIGNATURE");
      expect(verified.trust).toBe("TRUSTED_SIGNER");
      expect(verified.historicalTrust).toBe("TRUSTED_SIGNER");
      expect(verified.legalTitle).toBe(false);
      const unanchored = verifyExportDirectory(dir);
      expect(unanchored.ok).toBe(false);
      expect(unanchored.authenticity).toBe("UNTRUSTED_KEY");
      expect(unanchored.errors).toContain("TRUST_ANCHOR_REQUIRED");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
