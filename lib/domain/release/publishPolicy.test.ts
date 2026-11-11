import { describe, expect, it } from "vitest";
import {
  D_G4_DECISION_STATUS,
  evaluatePublishPolicy,
  evaluatePublishedImmutability,
  type PublishPolicyInput,
  type PublishPolicyMediaRef,
  type PublishPolicyParticipation,
  type PublishPolicyTrack,
} from "./publishPolicy";

const PROFILE = "profile-a";
const ACTOR = "moc:actor:a";

function media(
  partial: Partial<PublishPolicyMediaRef> & Pick<PublishPolicyMediaRef, "id" | "mediaKind">
): PublishPolicyMediaRef {
  return {
    uploadStatus: "READY",
    artistProfileId: PROFILE,
    deletedAt: null,
    ...partial,
  };
}

function baseTrack(overrides: Partial<PublishPolicyTrack> = {}): PublishPolicyTrack {
  const master = media({ id: "m1", mediaKind: "MASTER" });
  const preview = media({ id: "p1", mediaKind: "PREVIEW" });
  return {
    id: "t1",
    masterMediaAssetId: master.id,
    previewMediaAssetId: preview.id,
    master,
    preview,
    ...overrides,
  };
}

function ownerPart(
  overrides: Partial<PublishPolicyParticipation> = {}
): PublishPolicyParticipation {
  return {
    id: "part-owner",
    actorRef: ACTOR,
    revenueSharePercent: 100,
    revenueShareBps: 10_000,
    consentStatus: "VERIFIED",
    isReleaseOwner: true,
    ...overrides,
  };
}

function baseInput(overrides: Partial<PublishPolicyInput> = {}): PublishPolicyInput {
  return {
    actorRef: ACTOR,
    authorizedArtistProfileId: PROFILE,
    release: {
      id: "rel-1",
      status: "DRAFT",
      actorRef: ACTOR,
      artistProfileId: PROFILE,
      version: 1,
      soloCreator: true,
    },
    tracks: [baseTrack()],
    participations: [ownerPart()],
    ...overrides,
  };
}

function codes(input: PublishPolicyInput) {
  const result = evaluatePublishPolicy(input, { activateProposedRules: true });
  if (result.ok) return [] as string[];
  return result.denials.map((d) => d.code);
}

describe("evaluatePublishPolicy — decision gate", () => {
  it("evaluates by default when D-G4 decisions are ACCEPTED", () => {
    expect(D_G4_DECISION_STATUS).toBe("ACCEPTED");
    const result = evaluatePublishPolicy(baseInput());
    expect(result.ok).toBe(true);
  });
});

describe("evaluatePublishPolicy — media / splits / consent fixtures", () => {
  it("1. denies MASTER missing", () => {
    expect(
      codes(
        baseInput({
          tracks: [
            baseTrack({
              masterMediaAssetId: null,
              master: null,
            }),
          ],
        })
      )
    ).toContain("MASTER_MISSING");
  });

  it("2. denies PREVIEW missing", () => {
    expect(
      codes(
        baseInput({
          tracks: [
            baseTrack({
              previewMediaAssetId: null,
              preview: null,
            }),
          ],
        })
      )
    ).toContain("PREVIEW_MISSING");
  });

  it("3. denies asset not READY", () => {
    expect(
      codes(
        baseInput({
          tracks: [
            baseTrack({
              master: media({ id: "m1", mediaKind: "MASTER", uploadStatus: "PENDING" }),
            }),
          ],
        })
      )
    ).toContain("MASTER_NOT_READY");
  });

  it("4. denies asset of another ArtistProfile", () => {
    expect(
      codes(
        baseInput({
          tracks: [
            baseTrack({
              preview: media({
                id: "p1",
                mediaKind: "PREVIEW",
                artistProfileId: "profile-other",
              }),
            }),
          ],
        })
      )
    ).toContain("PREVIEW_CROSS_PROFILE");
  });

  it("5. denies splits under 10_000", () => {
    expect(
      codes(
        baseInput({
          participations: [ownerPart({ revenueShareBps: 9_999 })],
        })
      )
    ).toContain("SPLITS_BPS_NOT_10000");
  });

  it("6. denies splits over 10_000", () => {
    expect(
      codes(
        baseInput({
          participations: [ownerPart({ revenueShareBps: 10_001 })],
        })
      )
    ).toContain("SPLITS_BPS_NOT_10000");
  });

  it("7. allows exact 10_000 bps happy path", () => {
    const result = evaluatePublishPolicy(baseInput(), { activateProposedRules: true });
    expect(result).toEqual({ ok: true, releaseId: "rel-1", version: 1 });
  });

  it("8. denies non-exact Float conversion", () => {
    expect(
      codes(
        baseInput({
          participations: [
            ownerPart({ revenueShareBps: null, revenueSharePercent: 33.333 }),
          ],
        })
      )
    ).toContain("SPLITS_FLOAT_NON_EXACT");
  });

  it("9. denies absent consent", () => {
    expect(
      codes(
        baseInput({
          participations: [ownerPart({ consentStatus: "ABSENT" })],
        })
      )
    ).toContain("CONSENT_ABSENT");
  });

  it("10. denies stale consent", () => {
    expect(
      codes(
        baseInput({
          participations: [ownerPart({ consentStatus: "STALE" })],
        })
      )
    ).toContain("CONSENT_STALE");
  });

  it("11. denies collaborator without acceptance", () => {
    expect(
      codes(
        baseInput({
          release: {
            id: "rel-1",
            status: "DRAFT",
            actorRef: ACTOR,
            artistProfileId: PROFILE,
            version: 1,
            soloCreator: false,
          },
          participations: [
            ownerPart({ revenueShareBps: 5_000 }),
            {
              id: "part-collab",
              actorRef: "moc:actor:b",
              revenueSharePercent: 50,
              revenueShareBps: 5_000,
              consentStatus: "ABSENT",
              isReleaseOwner: false,
            },
          ],
        })
      )
    ).toContain("CONSENT_ABSENT");
  });

  it("12. denies unauthorized actor", () => {
    expect(codes(baseInput({ actorRef: "moc:actor:intruder" }))).toContain("NOT_AUTHORIZED");
  });

  it("13. denies already published", () => {
    const c = codes(
      baseInput({
        release: {
          id: "rel-1",
          status: "PUBLISHED",
          actorRef: ACTOR,
          artistProfileId: PROFILE,
          version: 1,
          soloCreator: true,
        },
      })
    );
    expect(c).toContain("ALREADY_PUBLISHED");
    expect(c).toContain("PUBLISHED_IMMUTABLE");
  });

  it("15. denies historical release without unambiguous profile association", () => {
    expect(
      codes(
        baseInput({
          release: {
            id: "rel-legacy",
            status: "DRAFT",
            actorRef: ACTOR,
            artistProfileId: null,
            version: 1,
            soloCreator: true,
          },
        })
      )
    ).toContain("PROFILE_OWNERSHIP_UNRESOLVED");
  });

  it("immutability helper blocks PUBLISHED edits", () => {
    const result = evaluatePublishedImmutability("PUBLISHED");
    expect(result.ok).toBe(false);
  });
});
