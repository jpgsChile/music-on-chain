import { readFileSync } from "node:fs";
import path from "node:path";
import type { PrismaClient } from "@prisma/client";
import { Keypair, Networks, hash } from "@stellar/stellar-sdk";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/fan-economy/route";
import { issueActorSession } from "@/lib/auth/actorSession";
import { PRIVY_ISSUER } from "@/lib/c-bind/fromPrivy";
import { createPrismaCBindStore } from "@/lib/c-bind/prismaStore";
import { provisionThenBind } from "@/lib/c-bind/session";
import { closeIsolatedPrisma, openIsolatedPrisma, reopenPrisma } from "@/lib/persistence/testDatabase";
import { sep53MessageDigest } from "./sep53";
import { accountReaderFromEnv, syncStellarProviderAssociation } from "./wallet";
import { createPrivyStellarDirectory } from "./privyDirectory";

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
    vi.unstubAllGlobals();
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

  it("issues one active challenge and binds at most one address under concurrent requests", async () => {
    database = await openIsolatedPrisma();
    const prisma = database.client;
    const fan = await session(prisma, "concurrent");
    const begin = () => POST(request(fan.token, { command: "beginStellarWalletChallenge" }));
    const starts = await Promise.all([begin(), begin()]);
    expect(starts.map((response) => response.status)).toEqual([200, 200]);
    const [first, second] = await Promise.all(starts.map((response) => response.json()));
    expect(first.value.digestHex).toBe(second.value.digestHex);
    const digest = Buffer.from(first.value.digestHex.slice(2), "hex");
    const keys = [Keypair.random(), Keypair.random()];
    const prove = (key: Keypair) => POST(request(fan.token, {
      command: "verifyStellarWalletOwnership",
      publicAddress: key.publicKey(),
      signature: sign(digest, key),
    }));
    const results = await Promise.all(keys.map(prove));
    expect(results.map((response) => response.status).sort()).toEqual([200, 409]);
    const winner = keys[results.findIndex((response) => response.ok)];
    const wallet = await prisma.stellarWalletCapability.findUniqueOrThrow({
      where: { actorRef_network: { actorRef: fan.session.actorRef, network: "testnet" } },
    });
    expect(wallet).toMatchObject({
      publicAddress: winner.publicKey(),
      ownershipStatus: "VERIFIED",
      challengeMessage: null,
      challengeExpiresAt: null,
    });
    expect((await prove(winner)).status).toBe(200);
  });

  it("reads only the Privy embedded Stellar wallets for the requested subject", async () => {
    const address = Keypair.random().publicKey();
    const wallet = { type: "wallet", chain_type: "stellar", connector_type: "embedded", wallet_client_type: "privy", address };
    const subject = "did:privy:owner";
    const getUser = vi.fn(async () => ({
      id: subject,
      linked_accounts: [wallet, { ...wallet, chain_type: "solana" }, { ...wallet, connector_type: "external" }],
    }));
    const directory = createPrivyStellarDirectory(getUser);
    await expect(directory.listStellarAddresses(subject)).resolves.toEqual([address]);
    expect(getUser).toHaveBeenCalledWith(subject);
    await expect(directory.listStellarAddresses("did:privy:other")).rejects.toMatchObject({
      code: "STELLAR_PROVIDER_UNAVAILABLE",
    });
  });

  it("checks the Horizon network before reporting account and issuer-specific trustline status", async () => {
    const address = Keypair.random().publicKey();
    const issuer = Keypair.random().publicKey();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const reader = accountReaderFromEnv({
      ...process.env,
      STELLAR_HORIZON_URL: "https://horizon.example",
      STELLAR_USDC_ISSUER: issuer,
    });
    fetchMock.mockResolvedValueOnce(Response.json({ network_passphrase: Networks.PUBLIC }));
    await expect(reader.read(address)).resolves.toEqual({ status: "unavailable" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fetchMock.mockResolvedValueOnce(Response.json({ network_passphrase: Networks.TESTNET }));
    fetchMock.mockResolvedValueOnce(Response.json({ balances: [
      { asset_type: "native", balance: "3.0000000" },
      { asset_code: "USDC", asset_issuer: Keypair.random().publicKey() },
    ] }));
    await expect(reader.read(address)).resolves.toMatchObject({
      status: "observed", exists: true, trustline: false, xlmReserve: true,
    });
    fetchMock.mockResolvedValueOnce(Response.json({ network_passphrase: Networks.TESTNET }));
    fetchMock.mockResolvedValueOnce(Response.json({ balances: [{ asset_code: "USDC", asset_issuer: issuer }] }));
    await expect(reader.read(address)).resolves.toMatchObject({ status: "observed", exists: true, trustline: true });
  });
});
