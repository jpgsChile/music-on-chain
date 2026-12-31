import { getArtistBySlug, getArtistWallet } from "@/data/artists";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ZERO_WALLET = "0x0000000000000000000000000000000000000000";

export const RESERVED_PUBLIC_SLUGS = new Set([
  "cleaver",
  "sou",
  "artists",
  "artist",
  "dashboard",
  "marketplace",
  "about",
  "fan-dashboard",
  "api",
]);

export function normalizePublicSlug(raw: string | null | undefined): string | null {
  if (raw == null) return null;
  const cleaned = raw
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/^@+/, "")
    .replace(/[._\s]+/g, "-")
    .replace(/[^a-z0-9-]/g, "")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  if (cleaned.length < 3) return null;
  if (!SLUG_RE.test(cleaned)) return null;
  return cleaned;
}

export function slugCandidates(input: {
  username?: string | null;
  artisticName?: string | null;
}): string[] {
  const fromUsername = normalizePublicSlug(input.username);
  const fromName = normalizePublicSlug(input.artisticName);
  return [...new Set([fromUsername, fromName].filter((value): value is string => Boolean(value)))];
}

export function isLegacyCatalogSlug(slug: string): boolean {
  return Boolean(getArtistBySlug(slug));
}

export function isLegacyCatalogOwner(slug: string, wallet: string | null | undefined): boolean {
  const artist = getArtistBySlug(slug);
  if (!artist || !wallet?.trim()) return false;
  const expected = getArtistWallet(artist).trim().toLowerCase();
  if (!expected || expected === ZERO_WALLET) return false;
  return wallet.trim().toLowerCase() === expected;
}

export function canAssignPublicSlug(input: {
  slug: string;
  wallet?: string | null;
  existingPublicSlug?: string | null;
}): boolean {
  if (input.existingPublicSlug === input.slug) return true;
  if (!isLegacyCatalogSlug(input.slug) && !RESERVED_PUBLIC_SLUGS.has(input.slug)) {
    return true;
  }
  if (isLegacyCatalogSlug(input.slug)) {
    return isLegacyCatalogOwner(input.slug, input.wallet);
  }
  return false;
}

export function withCollisionSuffix(base: string, attempt: number): string {
  if (attempt <= 1) return base;
  const suffix = `-${attempt}`;
  return `${base.slice(0, Math.max(3, 40 - suffix.length))}${suffix}`;
}
