/**
 * MediaStoragePort — domain boundary for private durable object storage (D1-B).
 * Concrete adapters (approved primary: R2 Standard) live outside this module. G2 wires them.
 */

import type { MediaKind } from "./types";

export type UploadIntent = {
  /** Owning profile — AuthZ must already have passed requireProfileAdmin. */
  artistProfileId: string;
  /** Verified session actor — never taken as sole proof from the client body. */
  actorRef: string;
  mediaKind: MediaKind;
  contentType: string;
  sizeBytes: number;
  /** Client-declared; server must re-verify after upload (G2). */
  sha256Hex: string;
  /**
   * Opaque object key assigned by the upload service (never chosen freely by the client).
   * Required for adapters that only sign a pre-allocated key.
   */
  objectKey: string;
};

export type PresignedPutTransport = {
  mode: "presigned_put";
  url: string;
  headers: Record<string, string>;
};

export type ServerProxyTransport = {
  mode: "server_proxy";
  uploadSessionId: string;
};

export type UploadTransport = PresignedPutTransport | ServerProxyTransport;

export type UploadGrant = {
  objectKey: string;
  expiresAt: string;
  transport: UploadTransport;
};

export type IntegrityExpectation = {
  contentType?: string;
  sizeBytes?: number;
  sha256Hex?: string;
};

export type ObjectMetadata = {
  objectKey: string;
  contentType: string;
  sizeBytes: number;
  sha256Hex: string | null;
  etag: string | null;
  lastModified: string | null;
};

export type ReadGrant = {
  expiresAt: string;
  /**
   * Short-lived URL or app-relative capability URL.
   * Never a permanent public object URL for masters.
   */
  url: string;
  /** MIME for the HTML Audio element; from asset metadata / ResponseContentType. */
  contentType: string;
};

/**
 * Provider-agnostic storage port. No vendor SDK types in this module.
 */
export type ReadGrantOptions = {
  /** Hint for ResponseContentType on the signed GET (optional). */
  contentType?: string;
};

export type MediaStoragePort = {
  createUploadIntent(input: UploadIntent): Promise<UploadGrant>;
  verifyUploadedObject(
    key: string,
    expected: IntegrityExpectation,
  ): Promise<ObjectMetadata>;
  createReadGrant(
    key: string,
    ttlSeconds: number,
    options?: ReadGrantOptions,
  ): Promise<ReadGrant>;
  deleteObject(key: string): Promise<void>;
};
