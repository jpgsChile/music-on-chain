import { describe, expect, it } from "vitest";
import type { ArtistProfileRecord } from "@/lib/artist-profile/types";
import { evaluateProfileAdmin } from "./requireProfileAdmin";

function profile(
  overrides: Partial<ArtistProfileRecord> & Pick<ArtistProfileRecord, "id" | "actorRef">,
): ArtistProfileRecord {
  return {
    artisticName: "Test Artist",
    country: null,
    username: null,
    biography: null,
    bannerUrl: null,
    avatarUrl: null,
    socials: {},
    verified: false,
    creativeRoles: [],
    defaultRoyaltySplits: [],
    attestationHash: null,
    attestationChainId: null,
    createdAt: "2026-11-01T00:00:00.000Z",
    updatedAt: "2026-11-01T00:00:00.000Z",
    wallet: null,
    ...overrides,
  };
}

describe("evaluateProfileAdmin — G1 AuthZ matrix", () => {
  it("allows the verified session Actor that administers the profile", () => {
    const result = evaluateProfileAdmin(
      "actor-a",
      profile({ id: "profile-1", actorRef: "actor-a" }),
    );
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.profile.id).toBe("profile-1");
      expect(result.profile.actorRef).toBe("actor-a");
    }
  });

  it("rejects when profile is missing", () => {
    const result = evaluateProfileAdmin("actor-a", null);
    expect(result).toEqual({
      ok: false,
      error: "PROFILE_NOT_FOUND",
      status: 404,
    });
  });

  it("rejects cross-profile access (Actor B on profile owned by A)", () => {
    const result = evaluateProfileAdmin(
      "actor-b",
      profile({ id: "profile-1", actorRef: "actor-a" }),
    );
    expect(result).toEqual({
      ok: false,
      error: "PROFILE_FORBIDDEN",
      status: 403,
    });
  });

  it("rejects unassigned profiles (no administrator Actor)", () => {
    const result = evaluateProfileAdmin(
      "actor-a",
      profile({ id: "profile-orphan", actorRef: null }),
    );
    expect(result).toEqual({
      ok: false,
      error: "PROFILE_UNASSIGNED",
      status: 403,
    });
  });

  it("rejects empty verified actorRef", () => {
    const result = evaluateProfileAdmin(
      "  ",
      profile({ id: "profile-1", actorRef: "actor-a" }),
    );
    expect(result).toEqual({
      ok: false,
      error: "UNAUTHENTICATED",
      status: 401,
    });
  });

  it("does not treat wallet or artistic name as authorization inputs", () => {
    // Authorization only compares verified actorRef to profile.actorRef.
    // Wallet/name on the record must not change the deny outcome for a stranger.
    const foreign = profile({
      id: "profile-1",
      actorRef: "actor-a",
      wallet: "0xabc",
      artisticName: "CLEAVER",
    });
    expect(evaluateProfileAdmin("actor-b", foreign).ok).toBe(false);
    expect(evaluateProfileAdmin("actor-a", foreign).ok).toBe(true);
  });
});
