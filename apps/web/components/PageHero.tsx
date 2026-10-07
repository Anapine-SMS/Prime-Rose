"use client";

import { Reveal } from "@/components/motion";
import { useBrand, useBlock } from "@/lib/brand-context";
import { blockText } from "@duga/core";
import ScallopDefs from "@/components/ScallopDefs";

/**
 * A page's top banner, read from that page's "hero" section for the current
 * school. Pages whose banner isn't editable (e.g. a news story) pass the text in.
 */
export default function PageHero(props: { page: string } | { kicker: string; title: string; subtitle?: string }) {
  const { brand } = useBrand();
  const hero = useBlock("page" in props ? props.page : "", "hero");
  const kicker = "page" in props ? blockText(hero, "kicker") : props.kicker;
  const title = "page" in props ? blockText(hero, "title") : props.title;
  const subtitle = "page" in props ? blockText(hero, "subtitle") : (props.subtitle ?? "");
  const isSecondary = brand === "SECONDARY";
  return (
    <section className={`pr2p-hero${isSecondary ? " pr2p-hero--straight" : ""}`}>
      {!isSecondary && <ScallopDefs />}
      <div className="pr2p-hero__pattern" aria-hidden="true" />
      <div className="pr2p-container pr2p-hero__inner">
        <Reveal>
          {kicker && <span className="pr2p-hero__kicker">{kicker}</span>}
          <h1>{title}</h1>
          {subtitle && <p>{subtitle}</p>}
        </Reveal>
      </div>
    </section>
  );
}
