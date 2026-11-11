import type { MediaKind } from "./types";

/** Pilot provisional limits — configurable via env (bytes). */
export const DEFAULT_MEDIA_MAX_BYTES: Record<MediaKind, number> = {
  COVER: 10 * 1024 * 1024,
  PREVIEW: 50 * 1024 * 1024,
  MASTER: 250 * 1024 * 1024,
};

/** Soft quota of READY+PENDING+UPLOADED+VERIFYING bytes per ArtistProfile (pilot). */
export const DEFAULT_PROFILE_STORAGE_QUOTA_BYTES = 2 * 1024 * 1024 * 1024; // 2 GiB

export const DEFAULT_INTENT_TTL_SECONDS = 15 * 60;
/** Short-lived PREVIEW read grants (D6-G3). Does not interrupt an in-flight transfer. */
export const DEFAULT_READ_GRANT_TTL_SECONDS = 60;
export const DEFAULT_MAX_INTENTS_PER_PROFILE_PER_HOUR = 60;
export const DEFAULT_MAX_PLAYBACK_GRANTS_PER_ACTOR_PER_MINUTE = 30;

export const ALLOWED_CONTENT_TYPES: Record<MediaKind, readonly string[]> = {
  COVER: ["image/jpeg", "image/png", "image/webp"],
  PREVIEW: [
    "audio/mpeg",
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/ogg",
    "audio/webm",
    "audio/mp4",
    "audio/x-m4a",
    "audio/flac",
  ],
  MASTER: [
    "audio/wav",
    "audio/x-wav",
    "audio/wave",
    "audio/flac",
    "audio/mpeg",
    "audio/ogg",
    "audio/mp4",
    "audio/x-m4a",
  ],
};

export function maxBytesForKind(kind: MediaKind): number {
  const envKey =
    kind === "COVER"
      ? "MOC_MEDIA_UPLOAD_MAX_COVER_BYTES"
      : kind === "PREVIEW"
        ? "MOC_MEDIA_UPLOAD_MAX_PREVIEW_BYTES"
        : "MOC_MEDIA_UPLOAD_MAX_MASTER_BYTES";
  const raw = process.env[envKey]?.trim();
  if (raw && /^\d+$/.test(raw)) return Number(raw);
  return DEFAULT_MEDIA_MAX_BYTES[kind];
}

export function profileStorageQuotaBytes(): number {
  const raw = process.env.MOC_MEDIA_PROFILE_QUOTA_BYTES?.trim();
  if (raw && /^\d+$/.test(raw)) return Number(raw);
  return DEFAULT_PROFILE_STORAGE_QUOTA_BYTES;
}

export function intentTtlSeconds(): number {
  const raw = process.env.MOC_MEDIA_UPLOAD_INTENT_TTL_SECONDS?.trim();
  if (raw && /^\d+$/.test(raw)) return Number(raw);
  return DEFAULT_INTENT_TTL_SECONDS;
}

export function maxIntentsPerProfilePerHour(): number {
  const raw = process.env.MOC_MEDIA_MAX_INTENTS_PER_PROFILE_PER_HOUR?.trim();
  if (raw && /^\d+$/.test(raw)) return Number(raw);
  return DEFAULT_MAX_INTENTS_PER_PROFILE_PER_HOUR;
}

export function readGrantTtlSeconds(): number {
  const raw = process.env.MOC_MEDIA_READ_GRANT_TTL_SECONDS?.trim();
  if (raw && /^\d+$/.test(raw)) return Number(raw);
  return DEFAULT_READ_GRANT_TTL_SECONDS;
}

export function maxPlaybackGrantsPerActorPerMinute(): number {
  const raw = process.env.MOC_MEDIA_MAX_PLAYBACK_GRANTS_PER_ACTOR_PER_MINUTE?.trim();
  if (raw && /^\d+$/.test(raw)) return Number(raw);
  return DEFAULT_MAX_PLAYBACK_GRANTS_PER_ACTOR_PER_MINUTE;
}

export function isAllowedContentType(kind: MediaKind, contentType: string): boolean {
  const normalized = contentType.trim().toLowerCase().split(";")[0]?.trim() ?? "";
  return (ALLOWED_CONTENT_TYPES[kind] as readonly string[]).includes(normalized);
}
