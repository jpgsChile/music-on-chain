import CampaignDesk from "@/components/fan-economy/CampaignDesk";
import { instawardsDemoConfig } from "@/lib/fan-economy/instawardsDemo";

export default function CampaignsPage() {
  return <CampaignDesk instawardsDemo={Boolean(instawardsDemoConfig())} />;
}
