import { describe, expect, it } from "vitest";
import { reconcileParticipantConsent } from "./consentReconcile";

const HASH = "a".repeat(64);

describe("reconcileParticipantConsent", () => {
  it("treats issued-but-not-accepted invite as ABSENT", () => {
    const r = reconcileParticipantConsent({
      participationId: "p1",
      actorRef: null,
      isReleaseOwner: false,
      soloCreatorRelease: false,
      currentConsentHash: HASH,
      invite: {
        issued: true,
        acceptedAt: null,
        consentPayloadHash: null,
        consentVersion: null,
        consentPurpose: null,
      },
      rightsConsent: null,
    });
    expect(r.status).toBe("ABSENT");
    expect(r.publishEligible).toBe(false);
    expect(r.notes).toContain("invite_issued_not_accepted");
  });

  it("marks legacy accept without hash as LEGACY_UNVERIFIED", () => {
    const r = reconcileParticipantConsent({
      participationId: "p1",
      actorRef: "moc:actor:b",
      isReleaseOwner: false,
      soloCreatorRelease: false,
      currentConsentHash: HASH,
      invite: {
        issued: true,
        acceptedAt: new Date(),
        consentPayloadHash: null,
        consentVersion: null,
        consentPurpose: null,
      },
      rightsConsent: null,
    });
    expect(r.status).toBe("LEGACY_UNVERIFIED");
    expect(r.publishEligible).toBe(false);
  });

  it("verifies matching invite hash", () => {
    const r = reconcileParticipantConsent({
      participationId: "p1",
      actorRef: "moc:actor:b",
      isReleaseOwner: false,
      soloCreatorRelease: false,
      currentConsentHash: HASH,
      invite: {
        issued: true,
        acceptedAt: new Date(),
        consentPayloadHash: HASH,
        consentVersion: "2",
        consentPurpose: "economic_participation",
      },
      rightsConsent: null,
    });
    expect(r.status).toBe("VERIFIED");
    expect(r.source).toBe("invite");
    expect(r.publishEligible).toBe(true);
  });

  it("marks stale when stored hash diverges", () => {
    const r = reconcileParticipantConsent({
      participationId: "p1",
      actorRef: "moc:actor:b",
      isReleaseOwner: false,
      soloCreatorRelease: false,
      currentConsentHash: HASH,
      invite: {
        issued: true,
        acceptedAt: new Date(),
        consentPayloadHash: "b".repeat(64),
        consentVersion: "2",
        consentPurpose: "economic_participation",
      },
      rightsConsent: null,
    });
    expect(r.status).toBe("STALE");
    expect(r.publishEligible).toBe(false);
  });

  it("rejects admin proxy for third parties", () => {
    const r = reconcileParticipantConsent({
      participationId: "p1",
      actorRef: "moc:actor:b",
      isReleaseOwner: false,
      soloCreatorRelease: false,
      currentConsentHash: HASH,
      invite: {
        issued: true,
        acceptedAt: new Date(),
        consentPayloadHash: HASH,
        consentVersion: "2",
        consentPurpose: "economic_participation",
      },
      rightsConsent: null,
      adminProxyConsentClaimed: true,
    });
    expect(r.status).toBe("VERIFIED");
    expect(r.adminProxyRejected).toBe(true);
    expect(r.publishEligible).toBe(false);
  });

  it("accepts RightsConsent when hash matches current terms", () => {
    const r = reconcileParticipantConsent({
      participationId: "p1",
      actorRef: "moc:actor:b",
      isReleaseOwner: false,
      soloCreatorRelease: false,
      currentConsentHash: HASH,
      invite: null,
      rightsConsent: {
        payloadHash: HASH,
        version: 1,
        claimObjectKind: "music_release",
        claimObjectId: "rel-1",
        claimState: "active",
        matchesCurrentHash: true,
      },
    });
    expect(r.status).toBe("VERIFIED");
    expect(r.source).toBe("rights_consent");
  });

  it("accepts owner self-consent when hash matches", () => {
    const r = reconcileParticipantConsent({
      participationId: "p-owner",
      actorRef: "moc:actor:a",
      isReleaseOwner: true,
      soloCreatorRelease: true,
      currentConsentHash: HASH,
      invite: null,
      rightsConsent: null,
      ownerSelfConsent: {
        payloadHash: HASH,
        consentedAt: new Date(),
        matchesCurrentHash: true,
      },
    });
    expect(r.status).toBe("VERIFIED");
    expect(r.source).toBe("owner_self");
    expect(r.publishEligible).toBe(true);
  });
});
