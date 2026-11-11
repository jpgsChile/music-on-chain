export type {
  MediaKind,
  MediaUploadStatus,
  MediaStorageProvider,
  MediaAssetRef,
} from "./types";
export { MEDIA_KINDS, MEDIA_UPLOAD_STATUSES } from "./types";

export type {
  UploadIntent,
  UploadGrant,
  UploadTransport,
  PresignedPutTransport,
  ServerProxyTransport,
  IntegrityExpectation,
  ObjectMetadata,
  ReadGrant,
  ReadGrantOptions,
  MediaStoragePort,
} from "./port";

export {
  MediaDomainError,
  isMediaDomainError,
  type MediaDomainErrorCode,
} from "./errors";

export {
  DEFAULT_MEDIA_MAX_BYTES,
  DEFAULT_READ_GRANT_TTL_SECONDS,
  ALLOWED_CONTENT_TYPES,
  maxBytesForKind,
  isAllowedContentType,
  readGrantTtlSeconds,
} from "./limits";

export { assertMediaStatusTransition } from "./statusTransitions";
export { allocateMediaObjectKey } from "./objectKey";
export { createMediaUploadIntent, completeMediaUpload } from "./uploadService";
export { createMemoryMediaStorage } from "./memoryMediaStorage";
export {
  resolveMediaStoragePort,
  installMediaStoragePortForTests,
} from "./storageFactory";
export { evaluatePreviewPlaybackAccess } from "./playbackPolicy";
export type { PlaybackPolicyDecision } from "./playbackPolicy";
export { issuePreviewReadGrant, loadAssetForPlayback } from "./accessService";
export type { PreviewPlaybackGrant } from "./accessService";
export {
  assertMediaPlaybackRateLimit,
  resetMediaPlaybackRateLimit,
} from "./playbackRateLimit";
export {
  DEFAULT_ORPHAN_POLICY,
  listOrphanCandidates,
  reconcileOrphanUploads,
  ORPHAN_CANDIDATE_STATUSES,
} from "./orphanPolicy";
export type {
  OrphanPolicyConfig,
  OrphanCandidate,
  OrphanCleanupResult,
} from "./orphanPolicy";
