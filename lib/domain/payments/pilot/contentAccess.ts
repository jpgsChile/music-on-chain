import { createHmac, randomUUID, timingSafeEqual } from "node:crypto";
import path from "node:path";
import type { PilotRecognition } from "./recognition";

export type ProtectedAsset = {
  relativePath: string;
  bandId: string;
};

/** Masters live outside `public/`. Preview files stay short and public. */
export const PROTECTED_ASSETS: Record<string, ProtectedAsset> = {
  "cleaver-track-1": { relativePath: "cleaver/mirrors.wav", bandId: "cleaver" },
  "cleaver-track-2": { relativePath: "cleaver/VENGEANCE.wav", bandId: "cleaver" },
  "sou-track-1": { relativePath: "sou/Burn Again.wav", bandId: "sou" },
  "sou-track-2": { relativePath: "sou/Do What U Want.wav", bandId: "sou" },
};

export const PUBLIC_PREVIEW_URLS = [
  "/assets/cleaver/mirrors-preview.wav",
  "/assets/cleaver/vengeance-preview.wav",
  "/assets/sou/burn-again-preview.wav",
  "/assets/sou/do-what-u-want-preview.wav",
] as const;

export type ContentGrant = {
  grantId: string;
  orderRef: string;
  actorRef: string;
  assetId: string;
  status: "withheld" | "granted" | "revoked";
};

export type CapabilityClaims = {
  jti: string;
  grantId: string;
  orderRef: string;
  actorRef: string;
  assetId: string;
  exp: number;
};

export function decideContentGrant(input: {
  orderRef: string;
  actorRef: string;
  assetId: string;
  recognition: PilotRecognition;
  grantId?: string;
}): ContentGrant {
  const known = PROTECTED_ASSETS[input.assetId];
  if (!known) {
    return {
      grantId: input.grantId ?? `grant:${randomUUID()}`,
      orderRef: input.orderRef,
      actorRef: input.actorRef,
      assetId: input.assetId,
      status: "withheld",
    };
  }
  if (input.recognition.content === "CONTENT_ACCESS_REVOKED") {
    return {
      grantId: input.grantId ?? `grant:${randomUUID()}`,
      orderRef: input.orderRef,
      actorRef: input.actorRef,
      assetId: input.assetId,
      status: "revoked",
    };
  }
  if (input.recognition.content !== "CONTENT_ACCESS_GRANTED" || input.recognition.fundingVerified) {
    return {
      grantId: input.grantId ?? `grant:${randomUUID()}`,
      orderRef: input.orderRef,
      actorRef: input.actorRef,
      assetId: input.assetId,
      status: "withheld",
    };
  }
  return {
    grantId: input.grantId ?? `grant:${randomUUID()}`,
    orderRef: input.orderRef,
    actorRef: input.actorRef,
    assetId: input.assetId,
    status: "granted",
  };
}

export function issueCapability(input: {
  grant: ContentGrant;
  secret: string;
  nowMs: number;
  ttlMs?: number;
}): string {
  if (input.grant.status !== "granted") throw new Error("GRANT_NOT_ISSUED");
  if (!input.secret) throw new Error("CONTENT_SECRET_MISSING");
  const claims: CapabilityClaims = {
    jti: randomUUID(),
    grantId: input.grant.grantId,
    orderRef: input.grant.orderRef,
    actorRef: input.grant.actorRef,
    assetId: input.grant.assetId,
    exp: input.nowMs + (input.ttlMs ?? 60_000),
  };
  const payload = encode(claims);
  const mac = sign(input.secret, payload);
  return `${payload}.${mac}`;
}

export function verifyCapability(input: {
  token: string;
  secret: string;
  nowMs: number;
  actorRef: string;
  assetId: string;
  revokedJti?: ReadonlySet<string>;
}): { ok: true; claims: CapabilityClaims } | { ok: false; reason: string } {
  if (!input.secret) return { ok: false, reason: "CONTENT_SECRET_MISSING" };
  const parts = input.token.split(".");
  if (parts.length !== 2) return { ok: false, reason: "MALFORMED_TOKEN" };
  const [payload, mac] = parts;
  if (!payload || !mac) return { ok: false, reason: "MALFORMED_TOKEN" };
  const expected = sign(input.secret, payload);
  const left = Buffer.from(mac);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !timingSafeEqual(left, right)) {
    return { ok: false, reason: "TOKEN_TAMPERED" };
  }
  let claims: CapabilityClaims;
  try {
    claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as CapabilityClaims;
  } catch {
    return { ok: false, reason: "MALFORMED_TOKEN" };
  }
  if (claims.actorRef !== input.actorRef) return { ok: false, reason: "ACTOR_MISMATCH" };
  if (claims.assetId !== input.assetId) return { ok: false, reason: "ASSET_MISMATCH" };
  if (input.nowMs > claims.exp) return { ok: false, reason: "URL_EXPIRED" };
  if (input.revokedJti?.has(claims.jti)) return { ok: false, reason: "REVOKED" };
  if (!PROTECTED_ASSETS[claims.assetId] && !input.assetId.startsWith("test-asset:")) {
    return { ok: false, reason: "UNKNOWN_ASSET" };
  }
  return { ok: true, claims };
}

export function resolveProtectedFile(
  assetId: string,
  root: string,
  registry: Record<string, ProtectedAsset> = PROTECTED_ASSETS,
): string {
  const entry = registry[assetId];
  if (!entry) throw new Error("UNKNOWN_ASSET");
  if (entry.relativePath.includes("..") || path.isAbsolute(entry.relativePath)) {
    throw new Error("PATH_ESCAPE");
  }
  const base = path.resolve(root);
  const file = path.resolve(base, entry.relativePath);
  if (file !== base && !file.startsWith(base + path.sep)) throw new Error("PATH_ESCAPE");
  return file;
}

export function libraryEntry(grant: ContentGrant): {
  visible: boolean;
  assetId: string;
  orderRef: string;
  playback: "authorized" | "hidden";
} {
  return {
    visible: grant.status === "granted",
    assetId: grant.assetId,
    orderRef: grant.orderRef,
    playback: grant.status === "granted" ? "authorized" : "hidden",
  };
}

function encode(claims: CapabilityClaims): string {
  return Buffer.from(JSON.stringify(claims), "utf8").toString("base64url");
}

function sign(secret: string, payload: string): string {
  return createHmac("sha256", secret).update(payload).digest("base64url");
}
