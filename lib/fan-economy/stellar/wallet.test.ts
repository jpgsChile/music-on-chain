import { readFileSync } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { Keypair, hash } from "@stellar/stellar-sdk";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it } from "vitest";
import { GET, POST } from "@/app/api/fan-economy/route";
import { issueActorSession } from "@/lib/auth/actorSession";
import { PRIVY_ISSUER } from "@/lib/c-bind/fromPrivy";
import { createPrismaCBindStore } from "@/lib/c-bind/prismaStore";
import { provisionThenBind } from "@/lib/c-bind/session";
import { closeIsolatedPrisma, openIsolatedPrisma, reopenPrisma } from "@/lib/persistence/testDatabase";
import { sep53MessageDigest } from "./sep53";
import { syncStellarProviderAssociation } from "./wallet";

async function session(client: PrismaClient, name: string) {
  const subject = `did:privy:stellar-${name}`;
  const bound = await provisionThenBind(createPrismaCBindStore(client), {
    authSubject: { issuer: PRIVY_ISSUER, subject },
    proof: { sufficient: true },
  });
  if (!bound.ok) throw new Error("Could not bind test actor");
  return issueActorSession({ actorRef: bound.value.actorRef, issuer: PRIVY_ISSUER, subject }, client);
}

function request(token?: string, body?: Record<string, unknown>) {
  const headers = new Headers();
  if (token) headers.set("cookie", `moc_actor_session=${token}`);
  if (body) headers.set("content-type", "application/json");
  return new NextRequest("http://localhost/api/fan-economy", {
    method: body ? "POST" : "GET",
    headers,
    body: body ? JSON.stringify(body) : undefined,
  });
}

function sign(messageDigest: Buffer, key: Keypair) {
  return Buffer.from(key.sign(messageDigest)).toString("base64");
}

describe("Stellar fan wallet", () => {
  let database: Awaited<ReturnType<typeof openIsolatedPrisma>> | undefined;

  afterEach(async () => {
    if (database) await closeIsolatedPrisma(database.client, database.file);
  });

  it("verifies SEP-53 ownership for the session actor and keeps provider metadata separate", async () => {
    database = await openIsolatedPrisma();
    const prisma = database.client;
    const fan = await session(prisma, "fan");
    const other = await session(prisma, "other");
    const key = Keypair.random();

    expect((await POST(request(undefined, { command: "beginStellarWalletChallenge" }))).status).toBe(401);
    const started = await (await POST(request(fan.token, {
      command: "beginStellarWalletChallenge",
      actorRef: other.session.actorRef,
    }))).json();
    expect(started.ok).toBe(true);
    const stored = await prisma.stellarWalletCapability.findUniqueOrThrow({
      where: { actorRef_network: { actorRef: fan.session.actorRef, network: "testnet" } },
    });
    expect(stored.challengeMessage).toContain(fan.session.actorRef);
    expect(stored.challengeMessage).not.toContain(other.session.actorRef);
    expect(stored.ownershipStatus).toBe("UNVERIFIED");

    const digest = sep53MessageDigest(stored.challengeMessage ?? "");
    expect(started.value.digestHex).toBe(`0x${digest.toString("hex")}`);
    const doubled = sign(Buffer.from(hash(digest)), key);
    const rejected = await POST(request(fan.token, {
      command: "verifyStellarWalletOwnership",
      publicAddress: key.publicKey(),
      signature: doubled,
    }));
    expect((await rejected.json()).error).toBe("SIGNATURE_REJECTED");

    const verified = await POST(request(fan.token, {
      command: "verifyStellarWalletOwnership",
      publicAddress: key.publicKey(),
      signature: sign(digest, key),
      actorRef: other.session.actorRef,
    }));
    expect(verified.status).toBe(200);
    const cross = await POST(request(other.token, {
      command: "verifyStellarWalletOwnership",
      publicAddress: key.publicKey(),
      signature: sign(digest, key),
    }));
    expect((await cross.json()).error).toBe("CHALLENGE_MISSING");
    expect(await prisma.stellarWalletCapability.count({ where: { actorRef: other.session.actorRef } })).toBe(0);

    const invalid = await POST(request(fan.token, {
      command: "beginStellarWalletChallenge",
    }));
    expect((await invalid.json()).value.alreadyVerified).toBe(true);
    const wrong = await POST(request(fan.token, {
      command: "verifyStellarWalletOwnership",
      publicAddress: "0x0000000000000000000000000000000000000000",
      signature: sign(digest, key),
    }));
    expect((await wrong.json()).error).toBe("INVALID_STELLAR_ADDRESS");

    const associated = await syncStellarProviderAssociation(
      fan.session.actorRef,
      fan.session.subject,
      { async listStellarAddresses() { return [key.publicKey()]; } },
      prisma,
    );
    expect(associated.wallet.providerAssociation).toBe("ASSOCIATED");
    expect(associated.wallet.ownershipStatus).toBe("VERIFIED");
    const mismatch = await syncStellarProviderAssociation(
      fan.session.actorRef,
      fan.session.subject,
      { async listStellarAddresses() { return ["GAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAWHF"]; } },
      prisma,
    );
    expect(mismatch.wallet.providerAssociation).toBe("MISMATCH");
    expect(mismatch.wallet.ownershipStatus).toBe("VERIFIED");

    const httpSync = await (await POST(request(fan.token, { command: "syncStellarProviderAssociation" }))).json();
    expect(httpSync.value.providerQuery).toBe("NOT_CONFIGURED");
    expect(httpSync.value.wallet.ownershipStatus).toBe("VERIFIED");

    const delegated = await POST(request(fan.token, { command: "enableDelegatedStellarSigning" }));
    expect((await delegated.json()).error).toBe("DELEGATED_SIGNING_DISABLED");

    const reopened = await reopenPrisma(database.file);
    const desk = await (await GET(request(fan.token))).json();
    expect(desk.stellar).toMatchObject({
      publicAddress: key.publicKey(),
      ownershipStatus: "VERIFIED",
      accountStatus: "not_queried",
      trustlineStatus: "not_queried",
      delegatedSigning: "DISABLED",
    });
    expect(JSON.stringify(desk.stellar)).not.toContain("balance");
    await reopened.$disconnect();
  });

  it("rejects an expired challenge and does not fall back to the week 1 demo", async () => {
    database = await openIsolatedPrisma();
    const prisma = database.client;
    const fan = await session(prisma, "expired");
    const key = Keypair.random();
    await POST(request(fan.token, { command: "beginStellarWalletChallenge" }));
    await prisma.stellarWalletCapability.update({
      where: { actorRef_network: { actorRef: fan.session.actorRef, network: "testnet" } },
      data: { challengeExpiresAt: new Date(Date.now() - 1000) },
    });
    const stored = await prisma.stellarWalletCapability.findUniqueOrThrow({
      where: { actorRef_network: { actorRef: fan.session.actorRef, network: "testnet" } },
    });
    const expired = await POST(request(fan.token, {
      command: "verifyStellarWalletOwnership",
      publicAddress: key.publicKey(),
      signature: sign(sep53MessageDigest(stored.challengeMessage ?? ""), key),
    }));
    expect((await expired.json()).error).toBe("CHALLENGE_EXPIRED");
    const demo = await POST(request(fan.token, { command: "ensureInstawardsDemoWallet" }));
    expect(demo.status).toBe(400);
    const source = readFileSync(path.join(process.cwd(), "lib/fan-economy/stellar/wallet.ts"), "utf8");
    expect(source).not.toContain("instawardsDemo");
    expect(source).not.toContain("fromSecret");
    expect(source).not.toContain("exportWallet");
  });
});
