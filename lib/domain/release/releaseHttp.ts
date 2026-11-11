/**
 * HTTP validation / sanitization for G4-B3 DRAFT-first release API.
 */

export class ReleaseHttpError extends Error {
  readonly code: string;
  readonly status: number;
  constructor(code: string, status: number, message?: string) {
    super(message ?? code);
    this.code = code;
    this.status = status;
  }
}

const EPHEMERAL_PREFIXES = ["blob:", "data:"];

function isEphemeralRef(value: string): boolean {
  const v = value.trim().toLowerCase();
  return EPHEMERAL_PREFIXES.some((p) => v.startsWith(p));
}

function looksLikeSignedUrl(value: string): boolean {
  const v = value.toLowerCase();
  return (
    v.includes("x-amz-signature") ||
    v.includes("x-amz-credential") ||
    v.includes("x-amz-algorithm") ||
    v.includes("x-amz-security-token")
  );
}

/** Reject client authority via storageKey / signed URL / ephemeral refs. */
export function assertSafePersistentMediaRefs(body: unknown, path = "body"): void {
  if (body == null) return;
  if (typeof body === "string") {
    if (isEphemeralRef(body)) {
      throw new ReleaseHttpError("EPHEMERAL_MEDIA_REF", 400, `${path} rejects blob:/data:`);
    }
    if (looksLikeSignedUrl(body)) {
      throw new ReleaseHttpError("SIGNED_URL_NOT_AUTHORITY", 400, `${path} rejects signed URL`);
    }
    return;
  }
  if (Array.isArray(body)) {
    body.forEach((item, i) => assertSafePersistentMediaRefs(item, `${path}[${i}]`));
    return;
  }
  if (typeof body === "object") {
    for (const [key, value] of Object.entries(body as Record<string, unknown>)) {
      if (key === "storageKey" || key === "objectKey") {
        throw new ReleaseHttpError("STORAGE_KEY_NOT_AUTHORITY", 400, `${path}.${key} rejected`);
      }
      if (
        (key === "previewUrl" ||
          key === "coverUrl" ||
          key === "audioUrl" ||
          key === "masterUrl" ||
          key === "url") &&
        typeof value === "string" &&
        value.trim()
      ) {
        if (isEphemeralRef(value)) {
          throw new ReleaseHttpError("EPHEMERAL_MEDIA_REF", 400, `${path}.${key}`);
        }
        if (looksLikeSignedUrl(value)) {
          throw new ReleaseHttpError("SIGNED_URL_NOT_AUTHORITY", 400, `${path}.${key}`);
        }
      }
      assertSafePersistentMediaRefs(value, `${path}.${key}`);
    }
  }
}

/** Strip secrets from API responses (never return R2 keys / grants). */
export function sanitizeReleaseForClient<T extends Record<string, unknown>>(release: T): T {
  const json = JSON.parse(JSON.stringify(release)) as Record<string, unknown>;
  stripSecrets(json);
  return json as T;
}

function stripSecrets(node: unknown): void {
  if (!node || typeof node !== "object") return;
  if (Array.isArray(node)) {
    node.forEach(stripSecrets);
    return;
  }
  const obj = node as Record<string, unknown>;
  for (const key of Object.keys(obj)) {
    if (
      key === "storageKey" ||
      key === "objectKey" ||
      key === "accessKey" ||
      key === "secretAccessKey" ||
      key === "grant"
    ) {
      delete obj[key];
      continue;
    }
    stripSecrets(obj[key]);
  }
}

export type ReleaseOwnershipRow = {
  id: string;
  actorRef: string;
  artistProfileId: string | null;
};

/**
 * Profile-scoped ownership. Legacy null artistProfileId only when Actor↔Profile is unique.
 * Never invents ownership for ambiguous multi-profile actors.
 */
export async function releaseReadableByProfile(input: {
  release: ReleaseOwnershipRow;
  artistProfileId: string;
  actorRef: string;
  profileCountForActor: number;
}): Promise<boolean> {
  const { release, artistProfileId, actorRef, profileCountForActor } = input;
  if (release.artistProfileId === artistProfileId) return true;
  if (release.artistProfileId != null) return false;
  if (release.actorRef !== actorRef) return false;
  if (profileCountForActor !== 1) return false;
  return true;
}
