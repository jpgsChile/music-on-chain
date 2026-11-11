import { describe, expect, it } from "vitest";
import {
  RELEASE_CLIENT_AUTHORITY_FIELDS,
  hasClientAuthorityFields,
} from "./clientAuthority";

describe("clientAuthority helper", () => {
  it("lists exactly the seven reserved top-level fields", () => {
    expect([...RELEASE_CLIENT_AUTHORITY_FIELDS]).toEqual([
      "actorRef",
      "version",
      "supersedesReleaseId",
      "status",
      "tokenId",
      "publishedAt",
      "artistProfileIdOwner",
    ]);
  });

  it("rejects on key presence regardless of value", () => {
    for (const key of RELEASE_CLIENT_AUTHORITY_FIELDS) {
      expect(hasClientAuthorityFields({ [key]: null })).toBe(true);
      expect(hasClientAuthorityFields({ [key]: false })).toBe(true);
      expect(hasClientAuthorityFields({ [key]: 0 })).toBe(true);
      expect(hasClientAuthorityFields({ [key]: "" })).toBe(true);
      expect(hasClientAuthorityFields({ [key]: "x" })).toBe(true);
    }
  });

  it("ignores nested domain fields and artistProfileId selector", () => {
    expect(
      hasClientAuthorityFields({
        artistProfileId: "profile-a",
        tracks: [{ version: "Radio Edit" }],
        collaborators: [{ actorRef: "moc:actor:x" }],
      })
    ).toBe(false);
  });

  it("does not recurse into nested objects for reserved keys", () => {
    expect(
      hasClientAuthorityFields({
        nested: { status: "PUBLISHED", actorRef: "moc:actor:x" },
      })
    ).toBe(false);
  });
});
