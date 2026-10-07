import { getWebsiteStatus } from "@/lib/site-data";
import { WEB_FEATURE_IDS } from "@duga/core";
import HomeSwitch from "@/components/homes/HomeSwitch";

export default async function HomePage() {
  const website = await getWebsiteStatus();
  const features = new Set(website.features.length ? website.features : WEB_FEATURE_IDS);

  if (!features.has("hero")) return null;

  return <HomeSwitch />;
}
