import { getSiteData, mergeContent } from "@/lib/site-data";
import { WEB_FEATURE_IDS } from "@duga/core";
import HomeSwitch from "@/components/homes/HomeSwitch";

export default async function HomePage() {
  const { content: raw, website } = await getSiteData();
  const content = mergeContent(raw);
  const features = new Set(website.features.length ? website.features : WEB_FEATURE_IDS);

  if (!features.has("hero")) return null;

  return <HomeSwitch content={content} />;
}
