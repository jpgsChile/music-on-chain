import { randomBytes } from "node:crypto";
import type { MediaKind } from "./types";

/** Opaque storage key — no artistic names, wallets, or client-controlled segments. */
export function allocateMediaObjectKey(input: {
  artistProfileId: string;
  mediaKind: MediaKind;
  assetId: string;
  version?: number;
}): string {
  const nonce = randomBytes(8).toString("hex");
  const version = input.version ?? 1;
  return `profiles/${input.artistProfileId}/${input.mediaKind}/${input.assetId}/v${version}/${nonce}`;
}
