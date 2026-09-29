"use client";

import { Reveal } from "@/components/motion";
import { useBrand } from "@/lib/brand-context";
import { Leaf, Spark, Cap } from "@/components/icons";

export default function FeePlans({
  plan1Title,
  plan1Text,
  plan2Title,
  plan2Text,
  plan3Title,
  plan3Text,
}: {
  plan1Title: string;
  plan1Text: string;
  plan2Title: string;
  plan2Text: string;
  plan3Title: string;
  plan3Text: string;
}) {
  const { brand } = useBrand();
  const showScholarships = brand !== "PRIMARY";

  return (
    <div className={showScholarships ? "pr2p-grid-3" : "pr2p-grid-2"} style={!showScholarships ? { maxWidth: 640, margin: "0 auto" } : undefined}>
      <Reveal>
        <div className="pr2p-value-card">
          <div className="pr2p-value-card__icon"><Leaf size={22} /></div>
          <h3>{plan1Title}</h3>
          <p>{plan1Text}</p>
        </div>
      </Reveal>
      <Reveal delay={100}>
        <div className="pr2p-value-card">
          <div className="pr2p-value-card__icon"><Spark size={22} /></div>
          <h3>{plan2Title}</h3>
          <p>{plan2Text}</p>
        </div>
      </Reveal>
      {showScholarships && (
        <Reveal delay={200}>
          <div className="pr2p-value-card">
            <div className="pr2p-value-card__icon"><Cap size={22} /></div>
            <h3>{plan3Title}</h3>
            <p>{plan3Text}</p>
          </div>
        </Reveal>
      )}
    </div>
  );
}
