-- Additive Week 2 pilot invite and seat quota.
-- Existing campaigns stay open. Invite campaigns require a cohort and a seat limit.

ALTER TABLE "Campaign" ADD COLUMN "accessMode" TEXT NOT NULL DEFAULT 'open';
ALTER TABLE "Campaign" ADD COLUMN "seatLimit" INTEGER;

CREATE TABLE "CampaignInvite" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "fanActorRef" TEXT NOT NULL,
    "invitedByActorRef" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CampaignInvite_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "CampaignSeat" (
    "id" TEXT NOT NULL,
    "campaignId" TEXT NOT NULL,
    "fanActorRef" TEXT NOT NULL,
    "assignmentId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CampaignSeat_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "CampaignInvite_campaignId_fanActorRef_key" ON "CampaignInvite"("campaignId", "fanActorRef");
CREATE INDEX "CampaignInvite_fanActorRef_idx" ON "CampaignInvite"("fanActorRef");
CREATE UNIQUE INDEX "CampaignSeat_campaignId_fanActorRef_key" ON "CampaignSeat"("campaignId", "fanActorRef");
CREATE UNIQUE INDEX "CampaignSeat_assignmentId_key" ON "CampaignSeat"("assignmentId");
CREATE INDEX "CampaignSeat_fanActorRef_idx" ON "CampaignSeat"("fanActorRef");

ALTER TABLE "CampaignInvite" ADD CONSTRAINT "CampaignInvite_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CampaignSeat" ADD CONSTRAINT "CampaignSeat_campaignId_fkey" FOREIGN KEY ("campaignId") REFERENCES "Campaign"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CampaignSeat" ADD CONSTRAINT "CampaignSeat_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "MissionAssignment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
