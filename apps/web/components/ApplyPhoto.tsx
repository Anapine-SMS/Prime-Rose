"use client";

import Photo from "@/components/Photo";
import { useBrand } from "@/lib/brand-context";

// Only one sub-brand's photo, matching the levels that brand actually
// offers — Prime Rose has no secondary, so it never shows a "Secondary" caption.
export default function ApplyPhoto({ primaryImage, secondaryImage }: { primaryImage: string; secondaryImage: string }) {
  const { brand, config } = useBrand();
  const image = brand === "PRIMARY" ? primaryImage : secondaryImage;
  return (
    <div className="pr2p-map-wrap">
      <Photo src={image} alt={`A ${config.shortName} student`} ratio="wide" caption={config.shortName} />
    </div>
  );
}
