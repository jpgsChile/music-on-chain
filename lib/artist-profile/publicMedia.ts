const DEFAULT_AVATAR = "/avatars/default.svg";
const DEFAULT_BANNER = "";

function isSafeMediaUrl(value: string): boolean {
  const src = value.trim();
  if (!src) return false;
  if (src.startsWith("/") && !src.startsWith("//")) return true;
  if (src.startsWith("data:image/")) return true;
  try {
    const url = new URL(src);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

export function publicAvatarUrl(raw: string | null | undefined): string {
  const src = raw?.trim() ?? "";
  return isSafeMediaUrl(src) ? src : DEFAULT_AVATAR;
}

export function publicBannerUrl(raw: string | null | undefined): string {
  const src = raw?.trim() ?? "";
  return isSafeMediaUrl(src) ? src : DEFAULT_BANNER;
}

export function isInlineMedia(src: string): boolean {
  return src.startsWith("data:image/");
}
