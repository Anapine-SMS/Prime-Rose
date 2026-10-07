"use client";

import { useBrand } from "@/lib/brand-context";
import PrimeRoseHome from "@/components/homes/PrimeRoseHome";
import UnicornCosmopolitanHome from "@/components/homes/UnicornCosmopolitanHome";

export default function HomeSwitch() {
  const { brand } = useBrand();
  return brand === "PRIMARY" ? <PrimeRoseHome /> : <UnicornCosmopolitanHome />;
}
