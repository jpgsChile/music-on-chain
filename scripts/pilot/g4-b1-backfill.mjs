#!/usr/bin/env node
/**
 * Controlled G4-B1 backfill against DATABASE_URL / DIRECT_URL.
 *
 *   node scripts/pilot/g4-b1-backfill.mjs           # dry-run (default)
 *   node scripts/pilot/g4-b1-backfill.mjs --apply   # write exact links / bps only
 *
 * Never infers ownership from wallet / artisticName / slug.
 * Never rewrites MusicRelease.status.
 */
import { config } from "dotenv";
import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import pg from "pg";

config();
config({ path: ".env.local" });

const dryRun = !process.argv.includes("--apply");

function exactPercentToBps(percent) {
  if (!Number.isFinite(percent) || percent < 0 || percent > 100) return null;
  const raw = percent * 100;
  const rounded = Math.round(raw);
  if (Math.abs(raw - rounded) > 1e-9) return null;
  if (rounded < 0 || rounded > 10_000) return null;
  return rounded;
}

const url = (process.env.DIRECT_URL || process.env.DATABASE_URL || "").trim();
if (!url.startsWith("postgres")) {
  console.error("DATABASE_URL / DIRECT_URL must be PostgreSQL");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

const report = {
  dryRun,
  releasesScanned: 0,
  artistProfileLinked: 0,
  artistProfileAmbiguousOrMissing: 0,
  ambiguousReleaseIds: [],
  participationsScanned: 0,
  bpsFilled: 0,
  bpsSkippedNonExact: 0,
  nonExactParticipationIds: [],
};

try {
  const releases = await prisma.musicRelease.findMany({
    select: { id: true, actorRef: true, artistProfileId: true },
  });
  report.releasesScanned = releases.length;

  for (const release of releases) {
    if (release.artistProfileId) continue;
    const profiles = await prisma.artistProfile.findMany({
      where: { actorRef: release.actorRef },
      select: { id: true },
      take: 2,
    });
    if (profiles.length !== 1) {
      report.artistProfileAmbiguousOrMissing += 1;
      report.ambiguousReleaseIds.push(release.id);
      continue;
    }
    report.artistProfileLinked += 1;
    if (!dryRun) {
      await prisma.musicRelease.update({
        where: { id: release.id },
        data: { artistProfileId: profiles[0].id },
      });
    }
  }

  const participations = await prisma.participation.findMany({
    select: { id: true, revenueSharePercent: true, revenueShareBps: true },
  });
  report.participationsScanned = participations.length;

  for (const row of participations) {
    if (row.revenueShareBps != null) continue;
    const bps = exactPercentToBps(row.revenueSharePercent);
    if (bps == null) {
      report.bpsSkippedNonExact += 1;
      report.nonExactParticipationIds.push(row.id);
      continue;
    }
    report.bpsFilled += 1;
    if (!dryRun) {
      await prisma.participation.update({
        where: { id: row.id },
        data: { revenueShareBps: bps },
      });
    }
  }

  console.log(JSON.stringify(report, null, 2));
} finally {
  await prisma.$disconnect();
  await pool.end();
}
