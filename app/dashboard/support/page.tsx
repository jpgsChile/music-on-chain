import SupportMusic from "@/components/fan-economy/SupportMusic";
import { instawardsDemoConfig } from "@/lib/fan-economy/instawardsDemo";

export default function SupportPage() {
  return <SupportMusic instawardsDemo={Boolean(instawardsDemoConfig())} />;
}
