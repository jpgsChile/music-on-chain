-- Additive consent evidence for an economic participation invite.
-- Null on historical accepts. Does not invent a hash and does not change share percents.

ALTER TABLE "ParticipationInvite" ADD COLUMN "consentPayloadHash" TEXT;
ALTER TABLE "ParticipationInvite" ADD COLUMN "consentVersion" TEXT;
ALTER TABLE "ParticipationInvite" ADD COLUMN "consentPurpose" TEXT;
