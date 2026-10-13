import { execFile } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import pg from "pg";
import {
  acquireEphemeralPostgres,
  currentEphemeralPostgresUrl,
  ephemeralPostgresContainerName,
  releaseEphemeralPostgres,
} from "./p3Postgres";

const exec = promisify(execFile);
const ROOT = path.resolve(__dirname, "../../../prisma/migrations");
const PENDING = [
  "20261012190000_revenue_funding_status",
  "20261012210000_soroban_publication_intent",
  "20261012223000_soroban_publication_recovery_count",
  "20261012233000_participation_consent_hash",
  "20261012240000_rights_persistence",
];

function migrationFiles() {
  return fs
    .readdirSync(ROOT)
    .filter((name) => fs.existsSync(path.join(ROOT, name, "migration.sql")))
    .sort();
}

function sqlFor(names: string[]) {
  return names.map((name) => fs.readFileSync(path.join(ROOT, name, "migration.sql"), "utf8")).join("\n");
}

function databaseUrl(base: string, name: string) {
  const url = new URL(base);
  url.pathname = `/${name}`;
  return url.toString();
}

async function apply(url: string, names: string[]) {
  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(sqlFor(names));
  } finally {
    await client.end();
  }
}

describe("ephemeral rehearsal of the five pending migrations", () => {
  beforeAll(async () => {
    await acquireEphemeralPostgres();
  }, 120_000);

  afterAll(async () => {
    await releaseEphemeralPostgres();
  }, 30_000);

  it("applies a fresh database and an incremental database, then restores the backup", async () => {
    const names = migrationFiles();
    expect(names.filter((name) => PENDING.includes(name))).toEqual(PENDING);
    expect(fs.readdirSync(ROOT).some((name) => name.includes("down") || name.includes("rollback"))).toBe(false);
    const container = ephemeralPostgresContainerName();
    if (!container) throw new Error("BLOCKED_BY_POSTGRES: rehearsal requires the ephemeral container");
    const admin = new pg.Client({ connectionString: currentEphemeralPostgresUrl() });
    await admin.connect();
    try {
      await admin.query("CREATE DATABASE moc_p5_fresh");
      await admin.query("CREATE DATABASE moc_p5_legacy");
    } finally {
      await admin.end();
    }

    const base = currentEphemeralPostgresUrl();
    const freshUrl = databaseUrl(base, "moc_p5_fresh");
    const legacyUrl = databaseUrl(base, "moc_p5_legacy");
    await apply(freshUrl, names);
    const fresh = new pg.Client({ connectionString: freshUrl });
    await fresh.connect();
    try {
      const checks = await fresh.query<{ conname: string }>(
        `SELECT conname FROM pg_constraint WHERE conname IN ('RightsClaim_legal_title_false', 'RightsDispute_no_settlement', 'SorobanPublicationIntent_redemptionId_fkey')`
      );
      expect(checks.rows.map((row) => row.conname).sort()).toEqual([
        "RightsClaim_legal_title_false",
        "RightsDispute_no_settlement",
        "SorobanPublicationIntent_redemptionId_fkey",
      ]);
      const indexes = await fresh.query<{ indexname: string }>(
        `SELECT indexname FROM pg_indexes WHERE indexname IN ('RightsClaim_actorRef_objectKind_objectId_kind_version_key', 'RightsConsent_actorRef_payloadHash_key', 'SorobanPublicationIntent_redemptionId_key', 'SorobanPublicationIntent_state_nextAttemptAt_idx')`
      );
      expect(indexes.rows).toHaveLength(4);
      await fresh.query(
        `INSERT INTO "RightsClaim" ("id","actorRef","objectKind","objectId","kind","statement","version","state","versionHash","legalTitle") VALUES ('claim-fresh','moc:actor:fresh','music_release','work-fresh','composition','Fresh','1','DECLARED','hash', false)`
      );
      await expect(
        fresh.query(`UPDATE "RightsClaim" SET "legalTitle" = true WHERE "id" = 'claim-fresh'`)
      ).rejects.toThrow();
    } finally {
      await fresh.end();
    }

    const baseline = names.filter((name) => !PENDING.includes(name));
    await apply(legacyUrl, baseline);
    const legacy = new pg.Client({ connectionString: legacyUrl });
    await legacy.connect();
    try {
      await legacy.query(`
        INSERT INTO "Actor" ("actorRef") VALUES ('moc:actor:rehearse-artist'), ('moc:actor:rehearse-fan');
        INSERT INTO "MusicalWork" ("id","actorRef","title") VALUES ('work-r','moc:actor:rehearse-artist','Rehearsal');
        INSERT INTO "MusicRelease" ("id","workId","actorRef","title","releaseType","language","primaryGenre")
          VALUES ('release-r','work-r','moc:actor:rehearse-artist','Rehearsal','single','es','Rock');
        INSERT INTO "Participation" ("id","releaseId","displayName","role","revenueSharePercent")
          VALUES ('part-r','release-r','Fan','author',20);
        INSERT INTO "ParticipationInvite" ("id","participationId","tokenHash","createdByActorRef")
          VALUES ('invite-r','part-r','token-r','moc:actor:rehearse-artist');
        INSERT INTO "EconomicRevenue" ("id","originKind","originId","grossUnits","protocolFeeUnits","convenienceFeeUnits","netUnits","scale","asset","policyId","policyVersion","ruleId","occurredAt")
          VALUES ('rev-r','sale','rev-r','100','10','0','90',6,'USDC','moc-product-fee-v2',2,'rule','2026-10-01T00:00:00.000Z');
        INSERT INTO "EconomicEntitlement" ("id","revenueId","distributionId","actorRef","units","scale","asset","shareBps","sourceKind","status","createdAt")
          VALUES ('ent-r','rev-r','dist-r','moc:actor:rehearse-artist','90',6,'USDC',9000,'participation','recorded','2026-10-01T00:00:00.000Z');
        INSERT INTO "Campaign" ("id","artistActorRef","title","asset","scale","committedUnits","reserveKind")
          VALUES ('camp-r','moc:actor:rehearse-artist','Rehearsal','USDC',6,'1','declared');
        INSERT INTO "Mission" ("id","campaignId","title","criterion","maximumRewardUnits","asset","scale","assignmentMode","status")
          VALUES ('mission-r','camp-r','Listen','listen','1','USDC',6,'single','open');
        INSERT INTO "MissionAssignment" ("id","missionId","fanActorRef","state")
          VALUES ('assign-r','mission-r','moc:actor:rehearse-fan','verified');
        INSERT INTO "RewardEntitlement" ("id","assignmentId","campaignId","fanActorRef","verificationId","authorizedUnits","consumedUnits","releasedUnits","asset","scale")
          VALUES ('reward-r','assign-r','camp-r','moc:actor:rehearse-fan','verify-r','1','1','0','USDC',6);
        INSERT INTO "Redemption" ("id","rewardEntitlementId","fanActorRef","releaseId","units","asset","scale","payloadHash","revenueId","state")
          VALUES ('redeem-r','reward-r','moc:actor:rehearse-fan','release-r','1','USDC',6,'hash-r','rev-r','recorded');
      `);
    } finally {
      await legacy.end();
    }

    await exec("docker", ["exec", container, "pg_dump", "-U", "moc", "-d", "moc_p5_legacy", "-Fc", "-f", "/tmp/moc-p5-legacy.dump"], {
      timeout: 30_000,
    });
    await apply(legacyUrl, PENDING);

    const upgraded = new pg.Client({ connectionString: legacyUrl });
    await upgraded.connect();
    try {
      const revenue = await upgraded.query<{ grossUnits: string; fundingStatus: string | null }>(
        `SELECT "grossUnits", "fundingStatus" FROM "EconomicRevenue" WHERE "id" = 'rev-r'`
      );
      expect(revenue.rows[0]?.grossUnits).toBe("100");
      expect(revenue.rows[0]?.fundingStatus).toBeNull();
      const invite = await upgraded.query<{ tokenHash: string; consentPayloadHash: string | null }>(
        `SELECT "tokenHash", "consentPayloadHash" FROM "ParticipationInvite" WHERE "id" = 'invite-r'`
      );
      expect(invite.rows[0]?.tokenHash).toBe("token-r");
      expect(invite.rows[0]?.consentPayloadHash).toBeNull();
      const entitlement = await upgraded.query<{ units: string }>(`SELECT "units" FROM "EconomicEntitlement" WHERE "id" = 'ent-r'`);
      expect(entitlement.rows[0]?.units).toBe("90");
      await upgraded.query(`UPDATE "EconomicRevenue" SET "fundingStatus" = 'declared' WHERE "id" = 'rev-r'`);
      await upgraded.query(
        `UPDATE "ParticipationInvite" SET "consentPayloadHash" = 'abc', "consentVersion" = '1', "consentPurpose" = 'economic_participation' WHERE "id" = 'invite-r'`
      );
      await upgraded.query(
        `INSERT INTO "RightsClaim" ("id","actorRef","objectKind","objectId","kind","statement","version","state","versionHash") VALUES ('claim-r','moc:actor:rehearse-artist','music_release','work-r','composition','Kept','1','DECLARED','hash-r')`
      );
      await upgraded.query(
        `INSERT INTO "SorobanPublicationIntent" ("id","operation","network","contractId","redemptionId","revenueId","economicHash","distributionHash","payload","payloadHash","state","nextAttemptAt","updatedAt") VALUES ('intent-r','lock','testnet','${"C" + "A".repeat(55)}','redeem-r','rev-r','eco','dist','{}','payload','PENDING','2026-10-13T00:00:00.000Z','2026-10-13T00:00:00.000Z')`
      );
      const intent = await upgraded.query<{ recoveryCount: number }>(
        `SELECT "recoveryCount" FROM "SorobanPublicationIntent" WHERE "id" = 'intent-r'`
      );
      expect(intent.rows[0]?.recoveryCount).toBe(0);
      const fk = await upgraded.query(
        `SELECT 1 FROM pg_constraint WHERE conname = 'SorobanPublicationIntent_redemptionId_fkey' AND confdeltype = 'r'`
      );
      expect(fk.rowCount).toBe(1);
    } finally {
      await upgraded.end();
    }

    await exec("docker", ["exec", container, "dropdb", "--if-exists", "-U", "moc", "moc_p5_restore"], { timeout: 30_000 });
    await exec("docker", ["exec", container, "createdb", "-U", "moc", "moc_p5_restore"], { timeout: 30_000 });
    await exec(
      "docker",
      ["exec", container, "pg_restore", "-U", "moc", "-d", "moc_p5_restore", "--no-owner", "/tmp/moc-p5-legacy.dump"],
      { timeout: 30_000 }
    );
    const restored = new pg.Client({ connectionString: databaseUrl(base, "moc_p5_restore") });
    await restored.connect();
    try {
      const columns = await restored.query(
        `SELECT column_name FROM information_schema.columns WHERE table_name = 'EconomicRevenue' AND column_name = 'fundingStatus'`
      );
      expect(columns.rowCount).toBe(0);
      const actor = await restored.query(`SELECT "actorRef" FROM "Actor" WHERE "actorRef" = 'moc:actor:rehearse-artist'`);
      expect(actor.rowCount).toBe(1);
      const rights = await restored.query(`SELECT to_regclass('public."RightsClaim"') AS name`);
      expect(rights.rows[0]?.name).toBeNull();
      const revenue = await restored.query<{ grossUnits: string }>(`SELECT "grossUnits" FROM "EconomicRevenue" WHERE "id" = 'rev-r'`);
      expect(revenue.rows[0]?.grossUnits).toBe("100");
    } finally {
      await restored.end();
    }
  });
});
