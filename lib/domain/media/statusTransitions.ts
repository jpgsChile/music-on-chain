import type { MediaUploadStatus } from "./types";
import { MediaDomainError } from "./errors";

const ALLOWED: Record<MediaUploadStatus, readonly MediaUploadStatus[]> = {
  PENDING: ["UPLOADED", "FAILED", "DELETED"],
  UPLOADED: ["VERIFYING", "FAILED", "DELETED"],
  VERIFYING: ["READY", "FAILED", "DELETED"],
  READY: ["DELETED"],
  FAILED: ["DELETED"],
  DELETED: [],
};

export function assertMediaStatusTransition(
  from: MediaUploadStatus,
  to: MediaUploadStatus,
): void {
  if (from === to) return;
  const next = ALLOWED[from];
  if (!next?.includes(to)) {
    throw new MediaDomainError(
      "MEDIA_INTENT_INVALID",
      `Illegal media status transition ${from} → ${to}`,
      409,
    );
  }
}

export function isTerminalFailure(status: MediaUploadStatus): boolean {
  return status === "FAILED" || status === "DELETED";
}
