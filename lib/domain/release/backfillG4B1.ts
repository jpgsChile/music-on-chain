import type { PrismaClient } from "@prisma/client";
import { exactPercentToBps } from "./bpsExact";

export type G4B1BackfillReport = {
  dryRun: boolean;
  releasesScanned: number;
  artistProfileLinked: number;
  artistProfileAmbiguousOrMissing: number;
  ambiguousReleaseIds: string[];
  participationsScanned: number;
  bpsFilled: number;
  bpsSkippedNonExact: number;
  nonExactParticipationIds: string[];
};

/**
 * Controlled B1 backfill (D-G4-06 / D-G4-04).
 * - artistProfileId only when Actor↔ArtistProfile is unique via ArtistProfile.actorRef.
 * - revenueShareBps only when Float→bps is exact.
 * Never infers ownership from wallet, artisticName, or username/slug.
 * Never rewrites status or deletes rows.
 */
export async function runG4B1Backfill(
  prisma: PrismaClient,
  options: { dryRun?: boolean } = {}
): Promise<G4B1BackfillReport> {
  const dryRun = options.dryRun !== false;

  const releases = await prisma.musicRelease.findMany({
    select: { id: true, actorRef: true, artistProfileId: true },
  });

  const ambiguousReleaseIds: string[] = [];
  let artistProfileLinked = 0;
  let artistProfileAmbiguousOrMissing = 0;

  for (const release of releases) {
    if (release.artistProfileId) continue;

    const profiles = await prisma.artistProfile.findMany({
      where: { actorRef: release.actorRef },
      select: { id: true },
      take: 2,
    });

    if (profiles.length !== 1) {
      artistProfileAmbiguousOrMissing += 1;
      ambiguousReleaseIds.push(release.id);
      continue;
    }

    artistProfileLinked += 1;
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

  const nonExactParticipationIds: string[] = [];
  let bpsFilled = 0;
  let bpsSkippedNonExact = 0;

  for (const row of participations) {
    if (row.revenueShareBps != null) continue;
    const bps = exactPercentToBps(row.revenueSharePercent);
    if (bps == null) {
      bpsSkippedNonExact += 1;
      nonExactParticipationIds.push(row.id);
      continue;
    }
    bpsFilled += 1;
    if (!dryRun) {
      await prisma.participation.update({
        where: { id: row.id },
        data: { revenueShareBps: bps },
      });
    }
  }

  return {
    dryRun,
    releasesScanned: releases.length,
    artistProfileLinked,
    artistProfileAmbiguousOrMissing,
    ambiguousReleaseIds,
    participationsScanned: participations.length,
    bpsFilled,
    bpsSkippedNonExact,
    nonExactParticipationIds,
  };
}
