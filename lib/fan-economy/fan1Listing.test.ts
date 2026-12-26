import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import {
  acceptMission,
  createCampaign,
  createMission,
  fanDesk,
  inviteCampaignFan,
} from "@/lib/fan-economy/service";

const ARTIST = "moc:actor:11111111-1111-4111-8111-111111111111";
const FAN = "moc:actor:22222222-2222-4222-8222-222222222222";
const STRANGER = "moc:actor:44444444-4444-4444-8444-444444444444";
const USDC = { asset: "USDC", scale: 6 };

describe("FAN1 mission listing", { timeout: 30_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
  });

  async function db() {
    const opened = await openIsolatedPrisma();
    client = opened.client;
    file = opened.file;
    await opened.client.actor.createMany({
      data: [ARTIST, FAN, STRANGER].map((actorRef) => ({ actorRef })),
    });
    return opened.client;
  }

  async function fan1Campaign(prisma: PrismaClient) {
    const prior = await createCampaign(
      { artistActorRef: ARTIST, title: "Prior open", committed: { units: 10_000_000n, ...USDC } },
      prisma
    );
    const priorMission = await createMission(
      {
        artistActorRef: ARTIST,
        campaignId: prior.id,
        title: "Prior mission",
        criterion: "Publica",
        maximumReward: { units: 1_000_000n, ...USDC },
        assignmentMode: "fan-accept",
      },
      prisma
    );
    await acceptMission({ fanActorRef: FAN, missionId: priorMission.id }, prisma);

    const campaign = await createCampaign(
      {
        artistActorRef: ARTIST,
        title: "FAN1",
        committed: { units: 10_000_000n, ...USDC },
        accessMode: "invite",
        seatLimit: 1,
      },
      prisma
    );
    const mission = await createMission(
      {
        artistActorRef: ARTIST,
        campaignId: campaign.id,
        title: "FAN1",
        criterion: "Publica el lanzamiento",
        maximumReward: { units: 5_000_000n, ...USDC },
        assignmentMode: "fan-accept",
        evidenceTemplate: "digital-promotion",
      },
      prisma
    );
    return { campaign, mission };
  }

  it("lists FAN1 for the invited fan even when that fan already has another participation", async () => {
    const prisma = await db();
    const { campaign, mission } = await fan1Campaign(prisma);
    await inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN }, prisma);

    const listed = await fanDesk(FAN, prisma);
    expect(listed.assignments).toHaveLength(1);
    expect(listed.missions.map((row) => row.id)).toEqual([mission.id]);
  });

  it("hides FAN1 from a fan who was not invited with the exact actor identifier", async () => {
    const prisma = await db();
    const { campaign, mission } = await fan1Campaign(prisma);
    await prisma.campaignInvite.create({
      data: {
        id: "invite:legacy-mismatch",
        campaignId: campaign.id,
        fanActorRef: "fan@example.com",
        invitedByActorRef: ARTIST,
      },
    });

    const listed = await fanDesk(FAN, prisma);
    expect(listed.missions.map((row) => row.id)).not.toContain(mission.id);
    expect(listed.assignments).toHaveLength(1);
    await expect(
      acceptMission({ fanActorRef: FAN, missionId: mission.id }, prisma)
    ).rejects.toMatchObject({ code: "NOT_INVITED" });
  });

  it("rejects email, wallet, incomplete, and unknown identifiers before writing an invite", async () => {
    const prisma = await db();
    const { campaign } = await fan1Campaign(prisma);
    await expect(
      inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: "fan@example.com" }, prisma)
    ).rejects.toMatchObject({ code: "FAN_ACTOR_EMAIL" });
    await expect(
      inviteCampaignFan(
        {
          artistActorRef: ARTIST,
          campaignId: campaign.id,
          fanActorRef: "0xaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        },
        prisma
      )
    ).rejects.toMatchObject({ code: "FAN_ACTOR_WALLET" });
    await expect(
      inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: "moc:actor:2222" }, prisma)
    ).rejects.toMatchObject({ code: "FAN_ACTOR_INCOMPLETE" });
    await expect(
      inviteCampaignFan(
        {
          artistActorRef: ARTIST,
          campaignId: campaign.id,
          fanActorRef: "moc:actor:55555555-5555-4555-8555-555555555555",
        },
        prisma
      )
    ).rejects.toMatchObject({ code: "FAN_ACTOR_NOT_FOUND" });
    expect(await prisma.campaignInvite.count({ where: { campaignId: campaign.id } })).toBe(0);
  });

  it("hides FAN1 after the invited fan already holds the campaign seat", async () => {
    const prisma = await db();
    const { campaign, mission } = await fan1Campaign(prisma);
    await inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN }, prisma);
    await acceptMission({ fanActorRef: FAN, missionId: mission.id }, prisma);

    const listed = await fanDesk(FAN, prisma);
    expect(listed.missions.map((row) => row.id)).not.toContain(mission.id);
    expect(listed.assignments.some((row) => row.missionTitle === "FAN1")).toBe(true);
  });

  it("keeps an uninvited fan from seeing FAN1", async () => {
    const prisma = await db();
    const { campaign, mission } = await fan1Campaign(prisma);
    await inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN }, prisma);

    const listed = await fanDesk(STRANGER, prisma);
    expect(listed.missions.map((row) => row.id)).not.toContain(mission.id);
  });
});
