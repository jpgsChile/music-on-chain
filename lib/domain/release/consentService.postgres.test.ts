import { afterEach, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { closeIsolatedPrisma, openIsolatedPrisma } from "@/lib/persistence/testDatabase";
import {
  INVITE_ACCEPT_STATEMENT_ID,
  OWNER_SELF_CONSENT_STATEMENT_ID,
} from "@/lib/domain/sovereignty/consent";
import { issueParticipationInvite } from "@/lib/domain/participation/invite";
import { acceptParticipationInvite } from "@/lib/domain/participation/invite";
import { assessUsdcDepositPolicy } from "@/lib/auth/usdcDepositPolicy";
import { createDraftRelease } from "./draftService";
import { publishRelease } from "./publishService";
import {
  ConsentServiceError,
  acceptParticipationConsent,
  getReleaseConsentBoard,
  requestParticipationConsent,
  revokeParticipationConsent,
} from "./consentService";

async function seedActors(client: PrismaClient) {
  await client.actor.create({ data: { actorRef: "moc:actor:owner" } });
  await client.actor.create({ data: { actorRef: "moc:actor:collab" } });
  await client.actor.create({ data: { actorRef: "moc:actor:stranger" } });
  await client.artistProfile.create({
    data: { id: "profile-owner", actorRef: "moc:actor:owner", artisticName: "Owner" },
  });
}

async function seedMedia(client: PrismaClient) {
  for (const [id, kind] of [
    ["m1", "MASTER"],
    ["p1", "PREVIEW"],
  ] as const) {
    await client.mediaAsset.create({
      data: {
        id,
        artistProfileId: "profile-owner",
        createdByActorRef: "moc:actor:owner",
        storageKey: `profiles/profile-owner/${kind}/${id}`,
        mediaKind: kind,
        contentType: "audio/wav",
        sizeBytes: 8n,
        declaredSha256: `${id}${"0".repeat(62)}`.slice(0, 64),
        verifiedSha256: `${id}${"0".repeat(62)}`.slice(0, 64),
        uploadStatus: "READY",
        updatedAt: new Date(),
      },
    });
  }
}

async function soloDraft(client: PrismaClient) {
  await seedActors(client);
  await seedMedia(client);
  const { release } = await createDraftRelease(
    {
      actorRef: "moc:actor:owner",
      artistProfileId: "profile-owner",
      draftIdempotencyKey: "solo-1",
      title: "Solo",
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "indie",
      soloCreator: true,
      tracks: [{ title: "T", masterMediaAssetId: "m1", previewMediaAssetId: "p1" }],
      participations: [
        {
          displayName: "Owner",
          actorRef: "moc:actor:owner",
          role: "composer",
          revenueSharePercent: 100,
          revenueShareBps: 10_000,
        },
      ],
    },
    client
  );
  return release;
}

async function duoDraft(client: PrismaClient) {
  await seedActors(client);
  await seedMedia(client);
  const { release } = await createDraftRelease(
    {
      actorRef: "moc:actor:owner",
      artistProfileId: "profile-owner",
      draftIdempotencyKey: "duo-1",
      title: "Duo",
      releaseType: "SINGLE",
      language: "es",
      primaryGenre: "indie",
      soloCreator: false,
      tracks: [{ title: "T", masterMediaAssetId: "m1", previewMediaAssetId: "p1" }],
      participations: [
        {
          displayName: "Owner",
          actorRef: "moc:actor:owner",
          role: "composer",
          revenueSharePercent: 60,
          revenueShareBps: 6_000,
        },
        {
          displayName: "Collab",
          actorRef: null,
          role: "performer",
          revenueSharePercent: 40,
          revenueShareBps: 4_000,
        },
      ],
    },
    client
  );
  return release;
}

describe("consentService — G4-B5 matrix", { timeout: 60_000 }, () => {
  let client: PrismaClient | undefined;
  let file: string | undefined;

  afterEach(async () => {
    if (client) await closeIsolatedPrisma(client, file);
    client = undefined;
    file = undefined;
  });

  it("1. owner individual self-consent is durable and verifiable", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const release = await soloDraft(client);
    const part = await client.participation.findFirstOrThrow({ where: { releaseId: release.id } });

    const req = await requestParticipationConsent(
      {
        participationId: part.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
      },
      client
    );
    expect(req.kind).toBe("owner_self");
    expect(req.statementId).toBe(OWNER_SELF_CONSENT_STATEMENT_ID);

    const accepted = await acceptParticipationConsent(
      {
        participationId: part.id,
        actorRef: "moc:actor:owner",
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      client
    );
    expect(accepted.status).toBe("VERIFIED");
    expect(accepted.idempotent).toBe(false);

    const again = await acceptParticipationConsent(
      {
        participationId: part.id,
        actorRef: "moc:actor:owner",
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      client
    );
    expect(again.idempotent).toBe(true);

    const board = await getReleaseConsentBoard(
      {
        releaseId: release.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
      },
      client
    );
    expect(board.publishBlocked).toBe(false);
    expect(board.rows[0]?.consentStatus).toBe("VERIFIED");
  });

  it("2–3. invite issued is not acceptance; invite accept verifies", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const release = await duoDraft(client);
    const collab = await client.participation.findFirstOrThrow({
      where: { releaseId: release.id, actorRef: null },
    });

    const issued = await requestParticipationConsent(
      {
        participationId: collab.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
      },
      client
    );
    expect(issued.kind).toBe("invite_issued");
    expect(issued.inviteToken).toBeTruthy();

    let board = await getReleaseConsentBoard(
      {
        releaseId: release.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
      },
      client
    );
    const collabRow = board.rows.find((r) => r.participationId === collab.id);
    expect(collabRow?.consentStatus).toBe("ABSENT");
    expect(collabRow?.inviteIssued).toBe(true);

    await acceptParticipationInvite(
      { token: issued.inviteToken!, actorRef: "moc:actor:collab" },
      client
    );

    board = await getReleaseConsentBoard(
      {
        releaseId: release.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
      },
      client
    );
    expect(board.rows.find((r) => r.participationId === collab.id)?.consentStatus).toBe(
      "VERIFIED"
    );
  });

  it("4–5. foreign actor and admin-on-behalf are rejected", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const release = await duoDraft(client);
    const collab = await client.participation.findFirstOrThrow({
      where: { releaseId: release.id, actorRef: null },
    });
    // Bind collab first so foreign/admin attempts hit proxy guards.
    const { token } = await issueParticipationInvite(
      { participationId: collab.id, ownerActorRef: "moc:actor:owner" },
      client
    );
    await acceptParticipationInvite({ token, actorRef: "moc:actor:collab" }, client);

    await expect(
      acceptParticipationConsent(
        {
          participationId: collab.id,
          actorRef: "moc:actor:stranger",
          statementId: INVITE_ACCEPT_STATEMENT_ID,
        },
        client
      )
    ).rejects.toMatchObject({ code: "ADMIN_PROXY_FORBIDDEN" } satisfies Partial<ConsentServiceError>);

    await expect(
      acceptParticipationConsent(
        {
          participationId: collab.id,
          actorRef: "moc:actor:owner",
          statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
          adminProxy: true,
        },
        client
      )
    ).rejects.toMatchObject({ code: "ADMIN_PROXY_FORBIDDEN" });

    await expect(
      acceptParticipationConsent(
        {
          participationId: collab.id,
          actorRef: "moc:actor:owner",
          statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
        },
        client
      )
    ).rejects.toMatchObject({ code: "ADMIN_PROXY_FORBIDDEN" });
  });

  it("6–8. revoke and split change mark consent stale / block publish", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const release = await soloDraft(client);
    const part = await client.participation.findFirstOrThrow({ where: { releaseId: release.id } });

    await acceptParticipationConsent(
      {
        participationId: part.id,
        actorRef: "moc:actor:owner",
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      client
    );

    await revokeParticipationConsent(
      { participationId: part.id, actorRef: "moc:actor:owner" },
      client
    );
    let board = await getReleaseConsentBoard(
      {
        releaseId: release.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
      },
      client
    );
    expect(board.rows[0]?.consentStatus).toBe("STALE");
    expect(board.publishBlocked).toBe(true);

    await acceptParticipationConsent(
      {
        participationId: part.id,
        actorRef: "moc:actor:owner",
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      client
    );

    await client.participation.update({
      where: { id: part.id },
      data: { revenueSharePercent: 99, revenueShareBps: 9_900 },
    });

    board = await getReleaseConsentBoard(
      {
        releaseId: release.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
      },
      client
    );
    expect(board.rows[0]?.consentStatus).toBe("STALE");

    await expect(
      publishRelease(
        {
          releaseId: release.id,
          actorRef: "moc:actor:owner",
          artistProfileId: "profile-owner",
        },
        client
      )
    ).rejects.toMatchObject({ code: "POLICY_DENIED" });
  });

  it("9. release version bump invalidates prior consent hash", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const release = await soloDraft(client);
    const part = await client.participation.findFirstOrThrow({ where: { releaseId: release.id } });
    await acceptParticipationConsent(
      {
        participationId: part.id,
        actorRef: "moc:actor:owner",
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      client
    );

    await client.musicRelease.update({
      where: { id: release.id },
      data: { version: 2 },
    });

    const board = await getReleaseConsentBoard(
      {
        releaseId: release.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
      },
      client
    );
    expect(board.rows[0]?.consentStatus).toBe("STALE");
  });

  it("10–13. duplicate accept idempotent; missing collab blocks; both verified allows domain publish", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const release = await duoDraft(client);
    const owner = await client.participation.findFirstOrThrow({
      where: { releaseId: release.id, actorRef: "moc:actor:owner" },
    });
    const collab = await client.participation.findFirstOrThrow({
      where: { releaseId: release.id, actorRef: null },
    });

    await acceptParticipationConsent(
      {
        participationId: owner.id,
        actorRef: "moc:actor:owner",
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      client
    );

    await expect(
      publishRelease(
        {
          releaseId: release.id,
          actorRef: "moc:actor:owner",
          artistProfileId: "profile-owner",
        },
        client
      )
    ).rejects.toMatchObject({ code: "POLICY_DENIED" });

    const { token } = await issueParticipationInvite(
      { participationId: collab.id, ownerActorRef: "moc:actor:owner" },
      client
    );
    await acceptParticipationInvite({ token, actorRef: "moc:actor:collab" }, client);

    const published = await publishRelease(
      {
        releaseId: release.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
      },
      client
    );
    expect(published.release.status).toBe("PUBLISHED");
  });

  it("14–16. unauthorized profile, invalid client hash, cross-release reuse blocked", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const release = await soloDraft(client);
    const part = await client.participation.findFirstOrThrow({ where: { releaseId: release.id } });

    await expect(
      getReleaseConsentBoard(
        {
          releaseId: release.id,
          actorRef: "moc:actor:stranger",
          artistProfileId: "profile-owner",
        },
        client
      )
    ).rejects.toMatchObject({ code: "NOT_AUTHORIZED" });

    await expect(
      acceptParticipationConsent(
        {
          participationId: part.id,
          actorRef: "moc:actor:owner",
          statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
          clientPayloadHash: "f".repeat(64),
        },
        client
      )
    ).rejects.toMatchObject({ code: "CLIENT_HASH_REJECTED" });

    await acceptParticipationConsent(
      {
        participationId: part.id,
        actorRef: "moc:actor:owner",
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      client
    );

    const other = await createDraftRelease(
      {
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
        draftIdempotencyKey: "other-rel",
        title: "Other",
        releaseType: "SINGLE",
        language: "es",
        primaryGenre: "indie",
        tracks: [{ title: "X", masterMediaAssetId: "m1", previewMediaAssetId: "p1" }],
        participations: [
          {
            displayName: "Owner",
            actorRef: "moc:actor:owner",
            role: "composer",
            revenueSharePercent: 100,
            revenueShareBps: 10_000,
          },
        ],
      },
      client
    );
    const otherPart = await client.participation.findFirstOrThrow({
      where: { releaseId: other.release.id },
    });
    const board = await getReleaseConsentBoard(
      {
        releaseId: other.release.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
      },
      client
    );
    expect(board.rows.find((r) => r.participationId === otherPart.id)?.consentStatus).toBe(
      "ABSENT"
    );
  });

  it("18–21. domain publish ok with consent; deposits stay locked; MASTER never in publish payload", async () => {
    const db = await openIsolatedPrisma();
    client = db.client;
    file = db.file;
    const release = await soloDraft(client);
    const part = await client.participation.findFirstOrThrow({ where: { releaseId: release.id } });
    await acceptParticipationConsent(
      {
        participationId: part.id,
        actorRef: "moc:actor:owner",
        statementId: OWNER_SELF_CONSENT_STATEMENT_ID,
      },
      client
    );
    const result = await publishRelease(
      {
        releaseId: release.id,
        actorRef: "moc:actor:owner",
        artistProfileId: "profile-owner",
      },
      client
    );
    expect(result.release.status).toBe("PUBLISHED");
    expect(JSON.stringify(result)).not.toMatch(/storageKey|profiles\//);
    expect(assessUsdcDepositPolicy(84532).depositsEnabled).toBe(false);
    expect(assessUsdcDepositPolicy(8453).depositsEnabled).toBe(false);
  });
});
