import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type pg from "pg";
import { acceptParticipationInvite, issueParticipationInvite, setAcceptReadBarrierForTests } from "@/lib/domain/participation/invite";
import { acquireEphemeralPostgres, ensureP3Schema, openP3Client, releaseEphemeralPostgres } from "./p3Postgres";

const ARTIST = "moc:actor:aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const FAN = "moc:actor:bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const OTHER = "moc:actor:cccccccc-cccc-4ccc-8ccc-cccccccccccc";

describe("real PostgreSQL consent concurrency", () => {
  let left: { pool: pg.Pool; prisma: PrismaClient } | undefined;
  let right: { pool: pg.Pool; prisma: PrismaClient } | undefined;

  beforeAll(async () => {
    await acquireEphemeralPostgres();
    await ensureP3Schema();
    left = openP3Client();
    right = openP3Client();
    await left.prisma.actor.createMany({
      data: [{ actorRef: ARTIST }, { actorRef: FAN }, { actorRef: OTHER }],
      skipDuplicates: true,
    });
  }, 120_000);

  afterAll(async () => {
    await left?.prisma.$disconnect();
    await right?.prisma.$disconnect();
    await left?.pool.end();
    await right?.pool.end();
    await releaseEphemeralPostgres();
  });

  async function invited(percent = 20) {
    const prisma = left!.prisma;
    const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
    const work = await prisma.musicalWork.create({ data: { actorRef: ARTIST, title: `Work ${suffix}` } });
    const release = await prisma.musicRelease.create({
      data: {
        workId: work.id,
        actorRef: ARTIST,
        title: `Release ${suffix}`,
        releaseType: "single",
        language: "es",
        primaryGenre: "pop",
      },
    });
    const participation = await prisma.participation.create({
      data: {
        releaseId: release.id,
        displayName: "Fan",
        role: "performer",
        revenueSharePercent: percent,
      },
    });
    const { token } = await issueParticipationInvite(
      { participationId: participation.id, ownerActorRef: ARTIST },
      prisma
    );
    return { participation, token };
  }

  it("uses two backend connections and Prisma's default isolation", async () => {
    const a = await left!.pool.connect();
    const b = await right!.pool.connect();
    try {
      const leftPid = await a.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      const rightPid = await b.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
      expect(leftPid.rows[0].pid).not.toBe(rightPid.rows[0].pid);
    } finally {
      a.release();
      b.release();
    }
    const rows = await left!.prisma.$transaction(async (tx) => {
      return tx.$queryRaw<Array<{ level: string }>>`SELECT current_setting('transaction_isolation') AS level`;
    });
    expect(rows[0]?.level).toBe("read committed");
  });

  it("rolls back a bind when a later statement fails", async () => {
    const { participation } = await invited();
    await expect(
      left!.prisma.$transaction(async (tx) => {
        await tx.participation.update({
          where: { id: participation.id },
          data: { actorRef: FAN },
        });
        throw new Error("FAIL_BETWEEN");
      })
    ).rejects.toThrow("FAIL_BETWEEN");
    const row = await right!.prisma.participation.findUnique({ where: { id: participation.id } });
    expect(row?.actorRef).toBeNull();
    expect(row?.revenueSharePercent).toBe(20);
  });

  it("lets one of two actors win on two connections", async () => {
    const { participation, token } = await invited(20);
    const results = await Promise.allSettled([
      acceptParticipationInvite({ token, actorRef: FAN }, left!.prisma),
      acceptParticipationInvite({ token, actorRef: OTHER }, right!.prisma),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ message: "ALREADY_BOUND" });
    const row = await left!.prisma.participation.findUnique({ where: { id: participation.id } });
    const invites = await left!.prisma.participationInvite.findMany({
      where: { participationId: participation.id },
    });
    expect(invites).toHaveLength(1);
    expect(invites[0]?.consentPayloadHash).toBe(
      (fulfilled[0] as PromiseFulfilledResult<{ consentPayloadHash: string }>).value.consentPayloadHash
    );
    expect(row?.actorRef).toBe((fulfilled[0] as PromiseFulfilledResult<{ actorRef: string }>).value.actorRef);
    expect(row?.revenueSharePercent).toBe(20);
  });

  it("treats the same actor on two connections as one consent", async () => {
    const { participation, token } = await invited(25);
    const [first, second] = await Promise.all([
      acceptParticipationInvite({ token, actorRef: FAN }, left!.prisma),
      acceptParticipationInvite({ token, actorRef: FAN }, right!.prisma),
    ]);
    expect(first.consentPayloadHash).toBe(second.consentPayloadHash);
    const invites = await left!.prisma.participationInvite.findMany({
      where: { participationId: participation.id },
    });
    expect(invites).toHaveLength(1);
    const row = await right!.prisma.participation.findUnique({ where: { id: participation.id } });
    expect(row?.actorRef).toBe(FAN);
    expect(row?.revenueSharePercent).toBe(25);
  });

  async function expectSingleBinding(
    participationId: string,
    percent: number,
    winner: { actorRef: string; consentPayloadHash: string }
  ) {
    const invites = await left!.prisma.participationInvite.findMany({ where: { participationId } });
    const row = await right!.prisma.participation.findUnique({ where: { id: participationId } });
    expect(invites).toHaveLength(1);
    expect(invites[0]?.consentPayloadHash).toBe(winner.consentPayloadHash);
    expect(row?.actorRef).toBe(winner.actorRef);
    expect(row?.revenueSharePercent).toBe(percent);
    expect(await left!.prisma.participation.count({ where: { id: participationId } })).toBe(1);
  }

  it("repeats both arrival orders and keeps one binding", async () => {
    for (const [firstActor, secondActor] of [
      [FAN, OTHER],
      [OTHER, FAN],
    ] as const) {
      const { participation, token } = await invited(20);
      const winner = await acceptParticipationInvite({ token, actorRef: firstActor }, left!.prisma);
      await expect(acceptParticipationInvite({ token, actorRef: secondActor }, right!.prisma)).rejects.toThrow(
        "ALREADY_BOUND"
      );
      const again = await acceptParticipationInvite({ token, actorRef: firstActor }, right!.prisma);
      expect(again.idempotent).toBe(true);
      expect(again.consentPayloadHash).toBe(winner.consentPayloadHash);
      await expectSingleBinding(participation.id, 20, winner);
    }

    for (let attempt = 0; attempt < 8; attempt += 1) {
      const { participation, token } = await invited(20);
      const results = await Promise.allSettled([
        acceptParticipationInvite({ token, actorRef: FAN }, left!.prisma),
        acceptParticipationInvite({ token, actorRef: OTHER }, right!.prisma),
      ]);
      const fulfilled = results.filter((result) => result.status === "fulfilled");
      const rejected = results.filter((result) => result.status === "rejected");
      expect(fulfilled).toHaveLength(1);
      expect(rejected).toHaveLength(1);
      expect((rejected[0] as PromiseRejectedResult).reason).toMatchObject({ message: "ALREADY_BOUND" });
      await expectSingleBinding(
        participation.id,
        20,
        (fulfilled[0] as PromiseFulfilledResult<{ actorRef: string; consentPayloadHash: string }>).value
      );
    }
  });

  it("classifies a torn read as ALREADY_BOUND when the other actor already committed", async () => {
    try {
      for (const [waitingActor, winnerActor] of [
        [FAN, OTHER],
        [OTHER, FAN],
      ] as const) {
        const { participation, token } = await invited(20);
        let release: () => void = () => undefined;
        const released = new Promise<void>((resolve) => {
          release = resolve;
        });
        let markEntered: () => void = () => undefined;
        const entered = new Promise<void>((resolve) => {
          markEntered = resolve;
        });
        let armed = true;
        setAcceptReadBarrierForTests(async () => {
          if (!armed) return;
          armed = false;
          markEntered();
          await released;
        });
        const waiting = acceptParticipationInvite({ token, actorRef: waitingActor }, left!.prisma);
        await entered;
        const winner = await acceptParticipationInvite({ token, actorRef: winnerActor }, right!.prisma);
        release();
        await expect(waiting).rejects.toThrow("ALREADY_BOUND");
        await expectSingleBinding(participation.id, 20, winner);
      }
    } finally {
      setAcceptReadBarrierForTests(null);
    }
  });

  it("keeps a same-actor hash mismatch distinct from another actor", async () => {
    const { participation, token } = await invited(20);
    const winner = await acceptParticipationInvite({ token, actorRef: FAN }, left!.prisma);
    await left!.prisma.participation.update({
      where: { id: participation.id },
      data: { revenueSharePercent: 30 },
    });
    await expect(acceptParticipationInvite({ token, actorRef: FAN }, right!.prisma)).rejects.toThrow(
      "CONSENT_VERSION_MISMATCH"
    );
    await expect(acceptParticipationInvite({ token, actorRef: OTHER }, left!.prisma)).rejects.toThrow("ALREADY_BOUND");
    const invite = await right!.prisma.participationInvite.findUnique({ where: { participationId: participation.id } });
    const row = await left!.prisma.participation.findUnique({ where: { id: participation.id } });
    expect(invite?.consentPayloadHash).toBe(winner.consentPayloadHash);
    expect(row?.actorRef).toBe(FAN);
    expect(row?.revenueSharePercent).toBe(30);
  });
});
