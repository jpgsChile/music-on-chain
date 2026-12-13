import type { PrismaClient } from "@prisma/client";
import { NextRequest } from "next/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "@/app/api/fan-economy/route";
import { issueActorSession } from "@/lib/auth/actorSession";
import { PRIVY_ISSUER } from "@/lib/c-bind/fromPrivy";
import { createPrismaCBindStore } from "@/lib/c-bind/prismaStore";
import { provisionThenBind } from "@/lib/c-bind/session";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import { instawardsDemoConfig } from "./instawardsDemo";

const environment = {
  NODE_ENV: "test",
  DATABASE_URL: "postgresql://localhost/moc_instawards_demo",
  MOC_INSTAWARDS_WEEK1_DEMO: "true",
  MOC_INSTAWARDS_DEMO_PEPPER: "local-test-fixture-only-never-deploy",
  MOC_TRUST_EXECUTION: "off",
  MOC_SETTLEMENT_ADAPTER: "mock",
} as NodeJS.ProcessEnv;

async function session(client: PrismaClient, name: string) {
  const subject = `did:privy:instawards-${name}`;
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

async function command(token: string, body: Record<string, unknown>) {
  const response = await POST(request(token, body));
  const json = await response.json();
  expect(response.status, JSON.stringify(json)).toBe(200);
  return json.value;
}

describe("Instawards Week 1 inside MOC", () => {
  let database: Awaited<ReturnType<typeof openIsolatedPrisma>> | undefined;

  afterEach(async () => {
    vi.unstubAllEnvs();
    if (database) await closeIsolatedPrisma(database.client, database.file);
  });

  it("enables the demo only for an explicitly configured local recording database", () => {
    expect(instawardsDemoConfig(environment)).not.toBeNull();
    expect(instawardsDemoConfig({ ...environment, NODE_ENV: "production" })).toBeNull();
    expect(instawardsDemoConfig({ ...environment, MOC_TRUST_EXECUTION: "soroban" })).toBeNull();
    expect(instawardsDemoConfig({ ...environment, MOC_SETTLEMENT_ADAPTER: "base" })).toBeNull();
    expect(instawardsDemoConfig({ ...environment, MOC_INSTAWARDS_DEMO_PEPPER: "" })).toBeNull();
    expect(instawardsDemoConfig({ ...environment, DATABASE_URL: "postgresql://server/moc_instawards_demo" })).toBeNull();
    expect(instawardsDemoConfig({ ...environment, DATABASE_URL: "postgresql://localhost/music_on_chain" })).toBeNull();
    expect(instawardsDemoConfig({ ...environment, DATABASE_URL: "postgresql://localhost/moc_instawards_demo?host=server" })).toBeNull();
  });

  it("creates a Studio campaign and records one join and one simulated claim for the signed-in fan", async () => {
    database = await openIsolatedPrisma();
    const prisma = database.client;
    for (const [key, value] of Object.entries(environment)) vi.stubEnv(key, value);

    const artist = await session(prisma, "artist");
    const fan = await session(prisma, "fan");
    const other = await session(prisma, "other");
    const walletCommand = { command: "ensureInstawardsDemoWallet" };
    const usdc = { asset: "USDC", scale: 6, units: "10000000" };

    expect((await POST(request(undefined, walletCommand))).status).toBe(401);
    const campaign = await command(artist.token, { command: "createCampaign", title: "Release campaign", ...usdc });
    const mission = await command(artist.token, {
      command: "createMission",
      campaignId: campaign.id,
      title: "Share the release",
      criterion: "Send your post",
      ...usdc,
    });
    const join = { command: "acceptMission", missionId: mission.id };
    const missingWallet = await (await POST(request(fan.token, join))).json();
    expect(missingWallet.error).toBe("DEMO_WALLET_REQUIRED");

    await Promise.all([
      command(fan.token, { ...walletCommand, actorRef: other.session.actorRef }),
      command(fan.token, walletCommand),
    ]);
    expect(await prisma.instawardsDemoWallet.count()).toBe(1);
    expect(await prisma.instawardsDemoWallet.findUnique({ where: { actorRef: other.session.actorRef } })).toBeNull();

    const assignment = await command(fan.token, join);
    expect((await command(fan.token, join)).id).toBe(assignment.id);
    const evidence = await command(fan.token, {
      command: "submitEvidence",
      assignmentId: assignment.id,
      statement: "Shared the release with the community.",
    });
    await command(artist.token, { command: "recordVerification", assignmentId: assignment.id, evidenceId: evidence.id, outcome: "accepted" });
    const authorized = await command(artist.token, { command: "authorizeReward", assignmentId: assignment.id, ...usdc });
    const claim = { command: "requestInstawardsDemoClaim", rewardEntitlementId: authorized.id };
    await command(other.token, walletCommand);
    expect((await POST(request(other.token, claim))).status).toBe(403);
    await Promise.all([command(fan.token, claim), command(fan.token, claim)]);

    const desk = await (await GET(request(fan.token))).json();
    expect(desk.assignments).toHaveLength(1);
    expect(desk.demo.wallet.publicAddress).toMatch(/^G[A-Z2-7]{55}$/);
    expect(desk.demo.claims).toHaveLength(1);
    expect(desk.demo.claims[0]).toMatchObject({
      beneficiary: desk.demo.wallet.publicAddress,
      amountMinor: "4000000",
      rewardEntitlementId: authorized.id,
    });
    expect(desk.purchasingPower[0].units).toBe(usdc.units);
    const otherDesk = await (await GET(request(other.token))).json();
    expect(otherDesk.demo.claims).toEqual([]);

    vi.stubEnv("MOC_INSTAWARDS_WEEK1_DEMO", "false");
    expect((await POST(request(fan.token, walletCommand))).status).toBe(400);
    expect((await (await GET(request(fan.token))).json()).demo).toBeUndefined();
  });
});
