import { artists, getArtistBySlug, getArtistWallet, type Artist } from "@/data/artists";
import { getPrisma } from "@/lib/db";
import { authorizedPublicLinks } from "./publicLinks";
import { publicAvatarUrl, publicBannerUrl } from "./publicMedia";
import { isLegacyCatalogOwner } from "./publicSlug";
import type { ArtistChannelSocials } from "./types";

/** Public catalog projection. No ActorRef, wallet, splits, or private config. */
export type PublicArtistProfile = {
  name: string;
  slug: string;
  bio: string;
  image: string;
  banner: string;
  links: ArtistChannelSocials;
};

export type PublicArtistPage = {
  profile: PublicArtistProfile;
  /** Server-only commercial catalog for historical checkout surfaces. */
  commercial: Artist | null;
};

const PUBLIC_SELECT = {
  artisticName: true,
  publicSlug: true,
  biography: true,
  avatarUrl: true,
  bannerUrl: true,
  socials: true,
  wallet: true,
  published: true,
} as const;

function jsonToSocials(value: unknown): ArtistChannelSocials {
  if (!value) return {};
  if (typeof value === "string") {
    try {
      const parsed = JSON.parse(value) as ArtistChannelSocials;
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch {
      return {};
    }
  }
  if (typeof value === "object" && !Array.isArray(value)) {
    return value as ArtistChannelSocials;
  }
  return {};
}

function historicalProfile(artist: Artist): PublicArtistProfile {
  return {
    name: artist.name,
    slug: artist.slug,
    bio: artist.description,
    image: publicAvatarUrl(artist.logoUrl),
    banner: publicBannerUrl(artist.coverUrl),
    links: authorizedPublicLinks(artist.socials),
  };
}

function persistedProfile(row: {
  artisticName: string;
  publicSlug: string | null;
  biography: string | null;
  avatarUrl: string | null;
  bannerUrl: string | null;
  socials: unknown;
}): PublicArtistProfile | null {
  const slug = row.publicSlug?.trim();
  const name = row.artisticName?.trim();
  if (!slug || !name) return null;
  return {
    name,
    slug,
    bio: row.biography?.trim() || "",
    image: publicAvatarUrl(row.avatarUrl),
    banner: publicBannerUrl(row.bannerUrl),
    links: authorizedPublicLinks(jsonToSocials(row.socials)),
  };
}

function mergeHistorical(
  historical: PublicArtistProfile,
  persisted: PublicArtistProfile
): PublicArtistProfile {
  return {
    name: persisted.name || historical.name,
    slug: historical.slug,
    bio: persisted.bio || historical.bio,
    image: persisted.image || historical.image,
    banner: persisted.banner || historical.banner,
    links: { ...historical.links, ...persisted.links },
  };
}

async function publishedRows() {
  return getPrisma().artistProfile.findMany({
    where: { published: true, publicSlug: { not: null } },
    select: PUBLIC_SELECT,
    orderBy: { artisticName: "asc" },
  });
}

function historicalOwnerRow<T extends { wallet: string | null; published: boolean }>(
  slug: string,
  rows: T[]
): T | undefined {
  return rows.find((row) => row.published && isLegacyCatalogOwner(slug, row.wallet));
}

export async function listPublicCatalog(): Promise<PublicArtistProfile[]> {
  let rows: Awaited<ReturnType<typeof publishedRows>> = [];
  try {
    rows = await publishedRows();
  } catch (error) {
    console.error("[listPublicCatalog]", error);
  }

  const historical = artists.map((artist) => {
    const base = historicalProfile(artist);
    const owner = historicalOwnerRow(artist.slug, rows);
    const overlay = owner ? persistedProfile(owner) : null;
    return overlay ? mergeHistorical(base, overlay) : base;
  });

  const historicalSlugs = new Set(historical.map((entry) => entry.slug));
  const historicalWallets = new Set(
    artists.map((artist) => getArtistWallet(artist).trim().toLowerCase()).filter(Boolean)
  );

  const published = rows.flatMap((row) => {
    const profile = persistedProfile(row);
    if (!profile) return [];
    if (historicalSlugs.has(profile.slug)) return [];
    const wallet = row.wallet?.trim().toLowerCase();
    if (wallet && historicalWallets.has(wallet) && wallet !== "0x0000000000000000000000000000000000000000") {
      return [];
    }
    return [profile];
  });

  return [...historical, ...published];
}

export async function getPublicArtistBySlug(slug: string): Promise<PublicArtistPage | null> {
  const normalized = slug.trim().toLowerCase();
  if (!normalized) return null;

  const historical = getArtistBySlug(normalized);
  let rows: Awaited<ReturnType<typeof publishedRows>> = [];
  try {
    rows = await publishedRows();
  } catch (error) {
    console.error("[getPublicArtistBySlug]", error);
  }

  if (historical) {
    const owner = historicalOwnerRow(historical.slug, rows);
    const overlay = owner ? persistedProfile(owner) : null;
    return {
      profile: overlay ? mergeHistorical(historicalProfile(historical), overlay) : historicalProfile(historical),
      commercial: historical,
    };
  }

  const match = rows.find((row) => row.publicSlug === normalized);
  const profile = match ? persistedProfile(match) : null;
  if (!profile) return null;
  return { profile, commercial: null };
}

export async function getPublishedPublicProfileByWallet(
  wallet: string
): Promise<PublicArtistProfile | null> {
  const normalized = wallet.trim().toLowerCase();
  if (!normalized) return null;
  const row = await getPrisma().artistProfile.findUnique({
    where: { wallet: normalized },
    select: PUBLIC_SELECT,
  });
  if (!row?.published) return null;
  return persistedProfile(row);
}

export const PUBLIC_ARTIST_DTO_KEYS = ["name", "slug", "bio", "image", "banner", "links"] as const;
