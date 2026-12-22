-- Corrective Week 2 pilot invite grants.
-- CampaignInvite and CampaignSeat stay reachable by the backend table owner.
-- PUBLIC and the Supabase API roles lose inherited table access.
-- Local PostgreSQL may not define anon or authenticated.

ALTER TABLE "CampaignInvite" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CampaignSeat" ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON TABLE "CampaignInvite" FROM PUBLIC;
REVOKE ALL ON TABLE "CampaignSeat" FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "CampaignInvite" FROM anon;
    REVOKE ALL ON TABLE "CampaignSeat" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "CampaignInvite" FROM authenticated;
    REVOKE ALL ON TABLE "CampaignSeat" FROM authenticated;
  END IF;
END $$;
