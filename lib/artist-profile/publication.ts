import { getPrisma } from "@/lib/db";
import { getProfileByActorRef } from "./repository";
import {
  canAssignPublicSlug,
  slugCandidates,
  withCollisionSuffix,
} from "./publicSlug";
import type { ArtistProfileRecord } from "./types";

export class PublicationError extends Error {
  constructor(
    message: string,
    readonly status: number
  ) {
    super(message);
  }
}

async function slugTaken(slug: string, profileId: string): Promise<boolean> {
  const existing = await getPrisma().artistProfile.findUnique({
    where: { publicSlug: slug },
    select: { id: true },
  });
  return Boolean(existing && existing.id !== profileId);
}

async function allocatePublicSlug(profile: ArtistProfileRecord): Promise<string> {
  if (profile.publicSlug) return profile.publicSlug;

  const bases = slugCandidates({
    username: profile.username,
    artisticName: profile.artisticName,
  });
  if (bases.length === 0) {
    throw new PublicationError("INCOMPLETE_PROFILE", 400);
  }

  for (const base of bases) {
    for (let attempt = 1; attempt <= 50; attempt += 1) {
      const candidate = withCollisionSuffix(base, attempt);
      if (
        !canAssignPublicSlug({
          slug: candidate,
          wallet: profile.wallet,
          existingPublicSlug: profile.publicSlug,
        })
      ) {
        continue;
      }
      if (!(await slugTaken(candidate, profile.id))) {
        return candidate;
      }
    }
  }

  throw new PublicationError("SLUG_UNAVAILABLE", 409);
}

export async function publishOwnedProfile(actorRef: string): Promise<ArtistProfileRecord> {
  const profile = await getProfileByActorRef(actorRef);
  if (!profile) throw new PublicationError("PROFILE_MISSING", 404);
  if (!profile.artisticName?.trim()) {
    throw new PublicationError("INCOMPLETE_PROFILE", 400);
  }

  const publicSlug = await allocatePublicSlug(profile);
  await getPrisma().artistProfile.update({
    where: { id: profile.id },
    data: {
      publicSlug,
      published: true,
      publishedAt: new Date(),
    },
  });

  const updated = await getProfileByActorRef(actorRef);
  if (!updated) throw new PublicationError("PROFILE_MISSING", 404);
  return updated;
}

export async function unpublishOwnedProfile(actorRef: string): Promise<ArtistProfileRecord> {
  const profile = await getProfileByActorRef(actorRef);
  if (!profile) throw new PublicationError("PROFILE_MISSING", 404);

  await getPrisma().artistProfile.update({
    where: { id: profile.id },
    data: { published: false },
  });

  const updated = await getProfileByActorRef(actorRef);
  if (!updated) throw new PublicationError("PROFILE_MISSING", 404);
  return updated;
}
