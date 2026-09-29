"use client";

import Photo from "@/components/Photo";
import { useBrand } from "@/lib/brand-context";

export default function AdmissionsFeeImages({ primaryImage, secondaryImage }: { primaryImage: string; secondaryImage: string }) {
  const { brand, config } = useBrand();
  const image = brand === "PRIMARY" ? primaryImage : secondaryImage;
  return (
    <div className="pr2p-map-wrap">
      <Photo src={image} alt={`${config.name} applicants welcome`} ratio="wide" caption={`${config.shortName} applicants welcome`} />
    </div>
  );
}
