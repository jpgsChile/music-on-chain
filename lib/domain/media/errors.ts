/**
 * Domain errors for media storage operations. Provider-agnostic codes.
 */

export type MediaDomainErrorCode =
  | "MEDIA_UNAUTHORIZED"
  | "MEDIA_FORBIDDEN"
  | "MEDIA_NOT_FOUND"
  | "MEDIA_INTENT_INVALID"
  | "MEDIA_CONTENT_TYPE_REJECTED"
  | "MEDIA_SIZE_REJECTED"
  | "MEDIA_INTEGRITY_MISMATCH"
  | "MEDIA_UPLOAD_INCOMPLETE"
  | "MEDIA_PROVIDER_UNAVAILABLE"
  | "MEDIA_READ_GRANT_DENIED";

export class MediaDomainError extends Error {
  readonly code: MediaDomainErrorCode;
  readonly status: number;

  constructor(code: MediaDomainErrorCode, message: string, status = 400) {
    super(message);
    this.name = "MediaDomainError";
    this.code = code;
    this.status = status;
  }
}

export function isMediaDomainError(value: unknown): value is MediaDomainError {
  return value instanceof MediaDomainError;
}
