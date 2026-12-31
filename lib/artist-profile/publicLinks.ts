import {
  CHANNEL_SOCIAL_KEYS,
  type ArtistChannelSocials,
  type ChannelSocialKey,
} from "./types";

function isPublicHttpUrl(value: string): boolean {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function authorizedPublicLinks(
  socials: ArtistChannelSocials | null | undefined
): ArtistChannelSocials {
  const out: ArtistChannelSocials = {};
  if (!socials) return out;
  for (const key of CHANNEL_SOCIAL_KEYS) {
    const value = socials[key]?.trim();
    if (value && isPublicHttpUrl(value)) {
      out[key as ChannelSocialKey] = value;
    }
  }
  return out;
}
