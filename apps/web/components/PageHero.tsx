"use client";

import { Reveal } from "@/components/motion";
import { useBrand } from "@/lib/brand-context";
import ScallopDefs from "@/components/ScallopDefs";

export default function PageHero({
  kicker,
  title,
  subtitle,
  brandAware = true,
}: {
  kicker: string;
  title: string;
  subtitle?: string;
  /** Set false for a kicker that already names something brand-neutral. */
  brandAware?: boolean;
}) {
  const { brand, config } = useBrand();
  const fullKicker = brandAware ? `${kicker} · ${config.shortName}` : kicker;
  // CMS copy is shared by both schools — always name the school being viewed.
  const localize = (text: string) =>
    brandAware
      ? text
          .replace(/Prime Rose (?:and|&) Unicorn Cosmopolitan Academy/g, config.name)
          .replace(/Prime Rose Academy|Unicorn Cosmopolitan College/g, config.name)
          .replace(/\bPRA\b/g, config.shortName)
      : text;
  const isSecondary = brand === "SECONDARY";
  return (
    <section className={`pr2p-hero${isSecondary ? " pr2p-hero--straight" : ""}`}>
      {!isSecondary && <ScallopDefs />}
      <div className="pr2p-hero__pattern" aria-hidden="true" />
      <div className="pr2p-container pr2p-hero__inner">
        <Reveal>
          <span className="pr2p-hero__kicker">{fullKicker}</span>
          <h1>{localize(title)}</h1>
          {subtitle && <p>{localize(subtitle)}</p>}
        </Reveal>
      </div>
    </section>
  );
}
