/**
 * Top-level reserved fields that clients must not supply on release write routes.
 * Presence alone triggers CLIENT_AUTHORITY_REJECTED — values are not inspected.
 * Nested domain fields (tracks[].version, collaborators[].actorRef) are out of scope.
 */
export const RELEASE_CLIENT_AUTHORITY_FIELDS = [
  "actorRef",
  "version",
  "supersedesReleaseId",
  "status",
  "tokenId",
  "publishedAt",
  "artistProfileIdOwner",
] as const;

export type ReleaseClientAuthorityField =
  (typeof RELEASE_CLIENT_AUTHORITY_FIELDS)[number];

/** True when body has any reserved top-level own property (key presence only). */
export function hasClientAuthorityFields(
  body: Record<string, unknown>
): boolean {
  return RELEASE_CLIENT_AUTHORITY_FIELDS.some((key) => Object.hasOwn(body, key));
}
