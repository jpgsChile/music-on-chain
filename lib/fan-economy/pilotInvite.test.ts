import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import {
  acceptMission,
  artistDesk,
  createCampaign,
  createMission,
  fanDesk,
  inviteCampaignFan,
  recordVerification,
  submitEvidence,
} from "@/lib/fan-economy/service";

const ARTIST = "moc:actor:11111111-1111-4111-8111-111111111111";
const FAN = "moc:actor:22222222-2222-4222-8222-222222222222";
const OTHER_FAN = "moc:actor:33333333-3333-4333-8333-333333333333";
const STRANGER = "moc:actor:44444444-4444-4444-8444-444444444444";
const USDC = { asset: "USDC", scale: 6 };
const POST = "https://social.example/posts/pilot-invite";

describe("Week 2 pilot invite and quota", { timeout: 30_000 }, () => {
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
      data: [ARTIST, FAN, OTHER_FAN, STRANGER].map((actorRef) => ({ actorRef })),
    });
    return opened.client;
  }

  async function inviteCampaign(
    prisma: PrismaClient,
    input: { title: string; seatLimit: number; missions?: string[] }
  ) {
    const campaign = await createCampaign(
      {
        artistActorRef: ARTIST,
        title: input.title,
        committed: { units: 10_000_000n, ...USDC },
        accessMode: "invite",
        seatLimit: input.seatLimit,
      },
      prisma
    );
    const missions = [];
    for (const title of input.missions ?? ["Share the release"]) {
      missions.push(
        await createMission(
          {
            artistActorRef: ARTIST,
            campaignId: campaign.id,
            title,
            criterion: "Publica el lanzamiento",
            maximumReward: { units: 5_000_000n, ...USDC },
            assignmentMode: "fan-accept",
            evidenceTemplate: "digital-promotion",
          },
          prisma
        )
      );
    }
    return { campaign, missions };
  }

  it("lets an invited fan join once and returns the same participation on retry", async () => {
    const prisma = await db();
    const { campaign, missions } = await inviteCampaign(prisma, { title: "Pilot", seatLimit: 2 });
    await inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN }, prisma);

    const listed = await fanDesk(FAN, prisma);
    expect(listed.missions.map((mission) => mission.id)).toEqual([missions[0].id]);
    expect(listed.missions[0]?.seatsRemaining).toBe(2);
    expect(JSON.stringify(listed)).not.toContain(OTHER_FAN);

    const first = await acceptMission({ fanActorRef: FAN, missionId: missions[0].id }, prisma);
    const retry = await acceptMission({ fanActorRef: FAN, missionId: missions[0].id }, prisma);
    expect(retry.id).toBe(first.id);
    expect(await prisma.campaignSeat.count({ where: { campaignId: campaign.id } })).toBe(1);
    expect(await prisma.missionAssignment.count()).toBe(1);

    const after = await fanDesk(FAN, prisma);
    expect(after.missions).toHaveLength(0);
    expect(after.assignments[0]?.id).toBe(first.id);
  });

  it("keeps an uninvited fan out of the list and of a direct mission id", async () => {
    const prisma = await db();
    const { campaign, missions } = await inviteCampaign(prisma, { title: "Pilot", seatLimit: 2 });
    await inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN }, prisma);

    const strangerDesk = await fanDesk(STRANGER, prisma);
    expect(strangerDesk.missions).toHaveLength(0);
    expect(JSON.stringify(strangerDesk)).not.toContain(FAN);
    await expect(
      acceptMission({ fanActorRef: STRANGER, missionId: missions[0].id }, prisma)
    ).rejects.toMatchObject({ code: "NOT_INVITED" });
    expect(await prisma.missionAssignment.count()).toBe(0);
    expect(await prisma.campaignSeat.count()).toBe(0);
  });

  it("counts one seat when the same fan tries two missions of the same campaign", async () => {
    const prisma = await db();
    const { campaign, missions } = await inviteCampaign(prisma, {
      title: "Pilot",
      seatLimit: 2,
      missions: ["Share the release", "Share the story"],
    });
    await inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN }, prisma);

    const first = await acceptMission({ fanActorRef: FAN, missionId: missions[0].id }, prisma);
    await expect(
      acceptMission({ fanActorRef: FAN, missionId: missions[1].id }, prisma)
    ).rejects.toMatchObject({ code: "CAMPAIGN_ALREADY_JOINED" });
    expect(await prisma.campaignSeat.count({ where: { campaignId: campaign.id } })).toBe(1);
    expect(await prisma.missionAssignment.count()).toBe(1);
    expect((await prisma.missionAssignment.findFirst())?.id).toBe(first.id);
  });

  it("keeps the original seat when the artist re-invites a fan who already joined", async () => {
    const prisma = await db();
    const { campaign, missions } = await inviteCampaign(prisma, {
      title: "Piloto · Aprobar",
      seatLimit: 1,
      missions: ["Comparte el lanzamiento piloto", "Mision invita 1 FAN"],
    });
    const firstInvite = await inviteCampaignFan(
      { artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN },
      prisma
    );
    expect(firstInvite.status).toBe("invited");
    const assignment = await acceptMission({ fanActorRef: FAN, missionId: missions[0].id }, prisma);

    const again = await inviteCampaignFan(
      { artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN },
      prisma
    );
    expect(again.status).toBe("already_participating");
    expect(again.id).toBe(firstInvite.id);
    expect(await prisma.campaignSeat.count({ where: { campaignId: campaign.id } })).toBe(1);
    expect(await prisma.missionAssignment.count({ where: { missionId: missions[0].id } })).toBe(1);
    expect(await prisma.missionAssignment.count({ where: { missionId: missions[1].id } })).toBe(0);
    expect((await prisma.missionAssignment.findUnique({ where: { id: assignment.id } }))?.id).toBe(assignment.id);

    const listed = await fanDesk(FAN, prisma);
    expect(listed.missions.map((mission) => mission.id)).not.toContain(missions[1].id);
    expect(listed.assignments.some((row) => row.id === assignment.id)).toBe(true);
  });

  it("lets only one invited fan take the last seat", async () => {
    const prisma = await db();
    const { campaign, missions } = await inviteCampaign(prisma, { title: "Pilot", seatLimit: 1 });
    await inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN }, prisma);
    await inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: OTHER_FAN }, prisma);

    const results = await Promise.allSettled([
      acceptMission({ fanActorRef: FAN, missionId: missions[0].id }, prisma),
      acceptMission({ fanActorRef: OTHER_FAN, missionId: missions[0].id }, prisma),
    ]);
    const fulfilled = results.filter((row) => row.status === "fulfilled");
    const rejected = results.filter((row) => row.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(rejected[0]).toMatchObject({ status: "rejected", reason: { code: "CAMPAIGN_FULL" } });
    expect(await prisma.campaignSeat.count({ where: { campaignId: campaign.id } })).toBe(1);
    expect(await prisma.missionAssignment.count()).toBe(1);

    const winner = fulfilled[0].status === "fulfilled" ? fulfilled[0].value.fanActorRef : "";
    const loser = winner === FAN ? OTHER_FAN : FAN;
    const loserDesk = await fanDesk(loser, prisma);
    expect(loserDesk.missions[0]?.seatsExhausted).toBe(true);
    expect(loserDesk.missions[0]?.seatsRemaining).toBe(0);
  });

  it("keeps open campaigns available without an invite", async () => {
    const prisma = await db();
    const open = await createCampaign(
      { artistActorRef: ARTIST, title: "Open campaign", committed: { units: 10_000_000n, ...USDC } },
      prisma
    );
    const first = await createMission(
      {
        artistActorRef: ARTIST,
        campaignId: open.id,
        title: "Open one",
        criterion: "Note",
        maximumReward: { units: 1_000_000n, ...USDC },
        assignmentMode: "fan-accept",
      },
      prisma
    );
    const second = await createMission(
      {
        artistActorRef: ARTIST,
        campaignId: open.id,
        title: "Open two",
        criterion: "Note",
        maximumReward: { units: 1_000_000n, ...USDC },
        assignmentMode: "fan-accept",
      },
      prisma
    );

    const listed = await fanDesk(STRANGER, prisma);
    expect(listed.missions.map((mission) => mission.id).sort()).toEqual([first.id, second.id].sort());
    const assignment = await acceptMission({ fanActorRef: STRANGER, missionId: first.id }, prisma);
    const other = await acceptMission({ fanActorRef: STRANGER, missionId: second.id }, prisma);
    expect(assignment.id).not.toBe(other.id);
    expect(await prisma.campaignSeat.count()).toBe(0);
    await expect(
      acceptMission({ fanActorRef: STRANGER, missionId: first.id }, prisma)
    ).rejects.toMatchObject({ code: "ASSIGNMENT_EXISTS" });
  });

  it("does not let an invite on one campaign open another invite campaign", async () => {
    const prisma = await db();
    const first = await inviteCampaign(prisma, { title: "Pilot A", seatLimit: 1 });
    const second = await inviteCampaign(prisma, { title: "Pilot B", seatLimit: 1 });
    await inviteCampaignFan(
      { artistActorRef: ARTIST, campaignId: first.campaign.id, fanActorRef: FAN },
      prisma
    );

    const listed = await fanDesk(FAN, prisma);
    expect(listed.missions.map((mission) => mission.id)).toEqual([first.missions[0].id]);
    await expect(
      acceptMission({ fanActorRef: FAN, missionId: second.missions[0].id }, prisma)
    ).rejects.toMatchObject({ code: "NOT_INVITED" });
  });

  it("keeps Week 2 evidence review working on the invited campaign", async () => {
    const prisma = await db();
    const { campaign, missions } = await inviteCampaign(prisma, { title: "Pilot", seatLimit: 2 });
    await inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN }, prisma);
    const assignment = await acceptMission({ fanActorRef: FAN, missionId: missions[0].id }, prisma);
    const evidence = await submitEvidence(
      { fanActorRef: FAN, assignmentId: assignment.id, statement: POST },
      prisma
    );
    await recordVerification(
      {
        verifierActorRef: ARTIST,
        assignmentId: assignment.id,
        evidenceId: evidence.id,
        outcome: "rejected",
        reason: "El enlace no es público",
      },
      prisma
    );
    const desk = await fanDesk(FAN, prisma);
    expect(desk.assignments[0]?.state).toBe("rejected");
    expect(desk.assignments[0]?.rejectionReason).toBe("El enlace no es público");
    const retry = await submitEvidence(
      { fanActorRef: FAN, assignmentId: assignment.id, statement: POST },
      prisma
    );
    expect(retry.id).toBe(evidence.id);
  });

  it("restricts invites to the campaign artist and hides the cohort from the fan desk", async () => {
    const prisma = await db();
    const { campaign } = await inviteCampaign(prisma, { title: "Pilot", seatLimit: 2 });
    await expect(
      inviteCampaignFan({ artistActorRef: FAN, campaignId: campaign.id, fanActorRef: OTHER_FAN }, prisma)
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    const invite = await inviteCampaignFan(
      { artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN },
      prisma
    );
    const again = await inviteCampaignFan(
      { artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN },
      prisma
    );
    expect(invite.status).toBe("invited");
    expect(again.id).toBe(invite.id);
    expect(again.status).toBe("already_invited");
    const artist = await artistDesk(ARTIST, prisma);
    expect(artist[0]?.accessMode).toBe("invite");
    expect(artist[0]?.inviteCount).toBe(1);
    expect(artist[0]?.seatEstimate).toBe(2);
    expect(JSON.stringify(await fanDesk(FAN, prisma))).not.toContain("invitedByActorRef");
  });

  it("enables RLS on invite tables and keeps the backend able to invite and seat a fan", async () => {
    const prisma = await db();
    const rls = await prisma.$queryRaw<Array<{ relname: string; relrowsecurity: boolean }>>`
      SELECT c.relname, c.relrowsecurity
      FROM pg_class c
      JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = 'public' AND c.relname IN ('CampaignInvite', 'CampaignSeat')
      ORDER BY c.relname
    `;
    expect(rls).toEqual([
      { relname: "CampaignInvite", relrowsecurity: true },
      { relname: "CampaignSeat", relrowsecurity: true },
    ]);
    const publicGrants = await prisma.$queryRaw<Array<{ table_name: string; grantee: string }>>`
      SELECT table_name, grantee
      FROM information_schema.role_table_grants
      WHERE table_schema = 'public'
        AND table_name IN ('CampaignInvite', 'CampaignSeat')
        AND grantee IN ('PUBLIC', 'anon', 'authenticated')
    `;
    expect(publicGrants).toEqual([]);

    const { campaign, missions } = await inviteCampaign(prisma, { title: "Pilot RLS", seatLimit: 1 });
    await inviteCampaignFan({ artistActorRef: ARTIST, campaignId: campaign.id, fanActorRef: FAN }, prisma);
    const assignment = await acceptMission({ fanActorRef: FAN, missionId: missions[0].id }, prisma);
    expect(await prisma.campaignInvite.count({ where: { campaignId: campaign.id } })).toBe(1);
    expect(await prisma.campaignSeat.count({ where: { campaignId: campaign.id, assignmentId: assignment.id } })).toBe(1);
  });
});
