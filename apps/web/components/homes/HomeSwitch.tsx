"use client";

import type { SiteContentData } from "@/lib/site-data";
import { useBrand } from "@/lib/brand-context";
import PrimeRoseHome from "@/components/homes/PrimeRoseHome";
import UnicornCosmopolitanHome from "@/components/homes/UnicornCosmopolitanHome";

export default function HomeSwitch({ content }: { content: SiteContentData }) {
  const { brand } = useBrand();
  return brand === "PRIMARY" ? <PrimeRoseHome content={content} /> : <UnicornCosmopolitanHome content={content} />;
}
