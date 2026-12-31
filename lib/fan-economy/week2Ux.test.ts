import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { getTranslations } from "@/lib/i18n";

describe("Week 2 evidence review UX", () => {
  it("puts fan missions before the Stellar account panel", () => {
    const fan = readFileSync("components/fan-economy/SupportMusic.tsx", "utf8");
    expect(fan.indexOf('id="fan-available-missions"')).toBeGreaterThan(-1);
    expect(fan.indexOf('id="fan-available-missions"')).toBeLessThan(fan.indexOf("<StellarFanPanel"));
    expect(fan.indexOf("{t.myMissions}")).toBeLessThan(fan.indexOf("<StellarFanPanel"));
    expect(fan).toContain("t.evidenceSubmittedInReview");
    expect(fan).toContain("t.approvedRewardPending");
    expect(fan).toContain("evidence-error-");
  });

  it("announces review, approval, and reward states in Spanish and English", () => {
    const es = getTranslations("es").studio.fanEconomy;
    const en = getTranslations("en").studio.fanEconomy;
    expect(es.sendEvidenceUrlHint).toBe("Pega el enlace público de tu publicación");
    expect(es.evidenceSubmittedInReview).toBe("Evidencia enviada · En revisión");
    expect(es.verifyEvidence).toBe("Aprobar evidencia");
    expect(es.reject).toBe("Rechazar con motivo");
    expect(es.approvedRewardPending).toBe("Aprobada · Recompensa pendiente");
    expect(es.stateRewardAuthorized).toBe("Recompensa autorizada");
    expect(es.authorize).toBe("Autorizar recompensa");
    expect(en.sendEvidenceUrlHint).toBe("Paste the public link to your post");
    expect(en.evidenceSubmittedInReview).toBe("Evidence submitted · In review");
    expect(en.verifyEvidence).toBe("Approve evidence");
    expect(en.reject).toBe("Reject with reason");
    expect(en.approvedRewardPending).toBe("Approved · Reward pending");
    expect(en.stateRewardAuthorized).toBe("Reward authorized");
    expect(en.authorize).toBe("Authorize reward");
  });

  it("opens the artist desk on the pending evidence queue", () => {
    const artist = readFileSync("components/fan-economy/CampaignDesk.tsx", "utf8");
    expect(artist.indexOf("{t.pendingReview}")).toBeGreaterThan(-1);
    expect(artist.indexOf("{t.pendingReview}")).toBeLessThan(artist.indexOf("<TestnetProof"));
    expect(artist).toContain("t.rejectReasonRequired");
    expect(artist).toContain("t.verifyEvidence");
    expect(artist).toContain("t.reject");
    expect(artist).toContain("t.authorize");
    expect(artist).toContain("t.approvedRewardPending");
    expect(artist).toContain("t.reviewedByArtist");
    expect(artist).toContain("assignment.verificationAt");
    expect(artist).toContain("t.seatLimit");
    expect(artist).toContain("inviteCampaignFan");
    expect(artist).toContain("t.campaignCreated");
    expect(artist).toContain("createCampaignThenReload");
    expect(artist).toContain("t.inviteFanHint");
    expect(artist).toContain("t.inviteSeatHint");
    expect(artist).toContain("t.inviteAlreadyParticipating");
    expect(artist).toContain("invite-form-");
    expect(artist).toContain("mission-form-");
    expect(artist.indexOf("invite-form-")).toBeLessThan(artist.indexOf("mission-form-"));
    expect(artist).toContain("reviewEvidenceOnce");
    expect(artist).toContain("tryClaimReview");
    expect(artist).toContain("mergeReviewQueue");
    expect(artist).toContain("heldReviewIds");
    expect(artist).toContain("onSaved");
    expect(artist).toContain('id="pending-review"');
    expect(artist).toContain("scrollIntoView");
    expect(artist).toContain("pendingCardHeights");
    expect(artist).toContain("minHeight");
    expect(artist).toContain("review-status-");
    expect(artist).toContain("openedPendingQueue");
    expect(artist).toContain("t.pendingReviewEmpty");
    expect(artist).not.toContain("queue.cards.length === 0) return null");
    expect(artist).toContain("disabled={reviewingId !== null}");
    expect(artist).toContain("t.reviewSaving");
    expect(artist).toContain("t.approvedRewardPending");
    expect(artist).toContain("t.authorizingReward");
    expect(getTranslations("es").studio.fanEconomy.reviewSaving).toBe("Guardando decisión");
    expect(getTranslations("en").studio.fanEconomy.reviewSaving).toBe("Saving decision");
    expect(getTranslations("es").studio.fanEconomy.authorizingReward).toBe("Autorizando…");
    expect(getTranslations("en").studio.fanEconomy.authorizingReward).toBe("Authorizing…");
    expect(getTranslations("es").studio.fanEconomy.pendingReviewEmpty).toBe("No hay evidencias pendientes");
    expect(getTranslations("en").studio.fanEconomy.pendingReviewEmpty).toBe("No evidence pending");
  });

  it("shows remaining pilot seats and an actionable last-seat message", () => {
    const fan = readFileSync("components/fan-economy/SupportMusic.tsx", "utf8");
    const es = getTranslations("es").studio.fanEconomy;
    const en = getTranslations("en").studio.fanEconomy;
    expect(fan).toContain("t.seatsRemaining");
    expect(fan).toContain("t.seatsExhausted");
    expect(fan).toContain("CAMPAIGN_FULL");
    expect(fan).toContain("t.missionAccepted");
    expect(fan).toContain("acceptMissionThenReload");
    expect(fan).toContain("orderFanAssignments");
    expect(fan).toContain("orderAvailableMissions");
    expect(es.seatsRemaining).toBe("Quedan {remaining} de {limit} cupos");
    expect(es.campaignFull).toBe("El cupo de esta campaña ya está completo.");
    expect(es.seatLimit).toBe("Cupo de fans");
    expect(en.seatsRemaining).toBe("{remaining} of {limit} seats left");
    expect(en.campaignFull).toBe("This campaign has no seats left.");
    expect(en.seatLimit).toBe("Fan seats");
  });
});
