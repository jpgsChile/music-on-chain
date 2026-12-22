import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import {
  acceptMission,
  authorizeReward,
  createCampaign,
  createMission,
  fanDesk,
  recordVerification,
  submitEvidence,
} from "@/lib/fan-economy/service";
import { startLocalTrust, type LocalSorobanTrust } from "@/lib/fan-economy/trust/localContract";

const ARTIST = "moc:actor:11111111-1111-4111-8111-111111111111";
const FAN = "moc:actor:22222222-2222-4222-8222-222222222222";
const OTHER_FAN = "moc:actor:33333333-3333-4333-8333-333333333333";
const STRANGER = "moc:actor:44444444-4444-4444-8444-444444444444";
const USDC = { asset: "USDC", scale: 6 };
const POST = "https://social.example/posts/week2";

describe("Week 2 evidence review", { timeout: 30_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;
  let trust: LocalSorobanTrust | undefined;

  afterEach(async () => {
    if (trust) await trust.stop();
    trust = undefined;
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
  });

  async function db() {
    const opened = await openIsolatedPrisma();
    client = opened.client;
    file = opened.file;
    return opened.client;
  }

  async function promotionMission(prisma: PrismaClient) {
    const campaign = await createCampaign(
      { artistActorRef: ARTIST, title: "Pilot", committed: { units: 10_000_000n, ...USDC } },
      prisma
    );
    const mission = await createMission(
      {
        artistActorRef: ARTIST,
        campaignId: campaign.id,
        title: "Share the release",
        criterion: "Publica el lanzamiento",
        maximumReward: { units: 5_000_000n, ...USDC },
        assignmentMode: "fan-accept",
        evidenceTemplate: "digital-promotion",
      },
      prisma
    );
    return { campaign, mission };
  }

  it("rejects an invalid promotion URL and keeps a legacy statement mission working", async () => {
    const prisma = await db();
    const { campaign, mission } = await promotionMission(prisma);
    const assignment = await acceptMission({ fanActorRef: FAN, missionId: mission.id }, prisma);
    await expect(
      submitEvidence({ fanActorRef: FAN, assignmentId: assignment.id, statement: "nota libre" }, prisma)
    ).rejects.toMatchObject({ code: "EVIDENCE_URL_INVALID" });

    const legacy = await createMission(
      {
        artistActorRef: ARTIST,
        campaignId: campaign.id,
        title: "Legacy",
        criterion: "Send a note",
        maximumReward: { units: 1_000_000n, ...USDC },
        assignmentMode: "fan-accept",
      },
      prisma
    );
    const legacyAssignment = await acceptMission({ fanActorRef: FAN, missionId: legacy.id }, prisma);
    const evidence = await submitEvidence(
      { fanActorRef: FAN, assignmentId: legacyAssignment.id, statement: "done" },
      prisma
    );
    expect(evidence.locator).toBe("done");
    expect(evidence.canonicalUrl).toBeNull();
  });

  it("treats equivalent URLs as one campaign delivery and returns the same retry", async () => {
    const prisma = await db();
    const { mission } = await promotionMission(prisma);
    const assignment = await acceptMission({ fanActorRef: FAN, missionId: mission.id }, prisma);
    const first = await submitEvidence(
      { fanActorRef: FAN, assignmentId: assignment.id, statement: `${POST}/?utm_source=ig#share` },
      prisma
    );
    const retry = await submitEvidence(
      { fanActorRef: FAN, assignmentId: assignment.id, statement: POST },
      prisma
    );
    expect(retry.id).toBe(first.id);
    expect(await prisma.evidenceRecord.count()).toBe(1);

    await recordVerification(
      {
        verifierActorRef: ARTIST,
        assignmentId: assignment.id,
        evidenceId: first.id,
        outcome: "accepted",
      },
      prisma
    );
    const retryAfterAccept = await submitEvidence(
      { fanActorRef: FAN, assignmentId: assignment.id, statement: `${POST}?utm_source=retry` },
      prisma
    );
    expect(retryAfterAccept.id).toBe(first.id);
    expect((await prisma.missionAssignment.findUnique({ where: { id: assignment.id } }))?.state).toBe(
      "verified"
    );
    expect(await prisma.evidenceRecord.count()).toBe(1);
    expect(await prisma.verificationRecord.count({ where: { assignmentId: assignment.id } })).toBe(1);

    const other = await acceptMission({ fanActorRef: OTHER_FAN, missionId: mission.id }, prisma);
    await expect(
      submitEvidence(
        { fanActorRef: OTHER_FAN, assignmentId: other.id, statement: `${POST}?fbclid=abc` },
        prisma
      )
    ).rejects.toMatchObject({ code: "EVIDENCE_URL_TAKEN" });
  });

  it("lets only one concurrent equivalent delivery win", async () => {
    const prisma = await db();
    const { mission } = await promotionMission(prisma);
    const first = await acceptMission({ fanActorRef: FAN, missionId: mission.id }, prisma);
    const second = await acceptMission({ fanActorRef: OTHER_FAN, missionId: mission.id }, prisma);
    const results = await Promise.allSettled([
      submitEvidence({ fanActorRef: FAN, assignmentId: first.id, statement: POST }, prisma),
      submitEvidence(
        { fanActorRef: OTHER_FAN, assignmentId: second.id, statement: `${POST}?utm_campaign=pilot` },
        prisma
      ),
    ]);
    const fulfilled = results.filter((row) => row.status === "fulfilled");
    const rejected = results.filter((row) => row.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect(await prisma.evidenceRecord.count()).toBe(1);
  });

  it("requires an explicit review, a rejection reason, and the campaign artist", async () => {
    const prisma = await db();
    const { mission } = await promotionMission(prisma);
    const assignment = await acceptMission({ fanActorRef: FAN, missionId: mission.id }, prisma);
    const evidence = await submitEvidence(
      { fanActorRef: FAN, assignmentId: assignment.id, statement: POST },
      prisma
    );
    await expect(
      recordVerification(
        {
          verifierActorRef: STRANGER,
          assignmentId: assignment.id,
          evidenceId: evidence.id,
          outcome: "accepted",
        },
        prisma
      )
    ).rejects.toMatchObject({ code: "VERIFICATION_AUTHORITY_DENIED" });
    await expect(
      recordVerification(
        {
          verifierActorRef: ARTIST,
          assignmentId: assignment.id,
          evidenceId: evidence.id,
          outcome: "rejected",
        },
        prisma
      )
    ).rejects.toMatchObject({ code: "REJECTION_REASON_REQUIRED" });
  });

  it("shows the rejection reason to the owning fan and blocks reward, including trust", async () => {
    const prisma = await db();
    trust = startLocalTrust();
    const { mission } = await promotionMission(prisma);
    const assignment = await acceptMission({ fanActorRef: FAN, missionId: mission.id }, prisma);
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
    const retryAfterReject = await submitEvidence(
      { fanActorRef: FAN, assignmentId: assignment.id, statement: POST },
      prisma
    );
    expect(retryAfterReject.id).toBe(evidence.id);
    const afterRetry = await fanDesk(FAN, prisma);
    expect(afterRetry.assignments[0]?.state).toBe("rejected");
    expect(afterRetry.assignments[0]?.rejectionReason).toBe("El enlace no es público");
    await expect(
      submitEvidence(
        { fanActorRef: FAN, assignmentId: assignment.id, statement: "https://social.example/posts/other" },
        prisma
      )
    ).rejects.toMatchObject({ code: "ASSIGNMENT_NOT_ACTIVE" });
    expect((await prisma.missionAssignment.findUnique({ where: { id: assignment.id } }))?.state).toBe(
      "rejected"
    );
    await expect(
      authorizeReward(
        { artistActorRef: ARTIST, assignmentId: assignment.id, amount: { units: 5_000_000n, ...USDC } },
        prisma
      )
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED" });
    await expect(
      authorizeReward(
        { artistActorRef: ARTIST, assignmentId: assignment.id, amount: { units: 5_000_000n, ...USDC } },
        prisma,
        trust
      )
    ).rejects.toMatchObject({ code: "VERIFICATION_REQUIRED" });
    expect(await prisma.rewardEntitlement.count()).toBe(0);
  });

  it("rejects a concurrent incompatible decision and a second decision on resolved evidence", async () => {
    const prisma = await db();
    const { mission } = await promotionMission(prisma);
    const assignment = await acceptMission({ fanActorRef: FAN, missionId: mission.id }, prisma);
    const evidence = await submitEvidence(
      { fanActorRef: FAN, assignmentId: assignment.id, statement: POST },
      prisma
    );
    const results = await Promise.allSettled([
      recordVerification(
        {
          verifierActorRef: ARTIST,
          assignmentId: assignment.id,
          evidenceId: evidence.id,
          outcome: "accepted",
        },
        prisma
      ),
      recordVerification(
        {
          verifierActorRef: ARTIST,
          assignmentId: assignment.id,
          evidenceId: evidence.id,
          outcome: "rejected",
          reason: "No cumple",
        },
        prisma
      ),
    ]);
    expect(results.filter((row) => row.status === "fulfilled")).toHaveLength(1);
    expect(results.filter((row) => row.status === "rejected")).toHaveLength(1);
    await expect(
      recordVerification(
        {
          verifierActorRef: ARTIST,
          assignmentId: assignment.id,
          evidenceId: evidence.id,
          outcome: "accepted",
        },
        prisma
      )
    ).rejects.toMatchObject({ code: "VERIFICATION_ALREADY_RESOLVED" });
  });

  it("keeps reading a previous evidence locator", async () => {
    const prisma = await db();
    const campaign = await createCampaign(
      { artistActorRef: ARTIST, title: "Legacy campaign", committed: { units: 10_000_000n, ...USDC } },
      prisma
    );
    const mission = await createMission(
      {
        artistActorRef: ARTIST,
        campaignId: campaign.id,
        title: "Legacy",
        criterion: "Note",
        maximumReward: { units: 1_000_000n, ...USDC },
        assignmentMode: "fan-accept",
      },
      prisma
    );
    const assignment = await acceptMission({ fanActorRef: FAN, missionId: mission.id }, prisma);
    await prisma.evidenceRecord.create({
      data: {
        id: "evidence:legacy-row",
        assignmentId: assignment.id,
        submitterActorRef: FAN,
        contentHash: "abc",
        locator: "inline:aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa",
        campaignId: campaign.id,
      },
    });
    await prisma.missionAssignment.update({
      where: { id: assignment.id },
      data: { state: "evidence-submitted" },
    });
    const desk = await fanDesk(FAN, prisma);
    expect(desk.assignments[0]?.evidenceText).toBeNull();
  });
});
