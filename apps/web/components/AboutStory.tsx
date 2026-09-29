"use client";

import Link from "next/link";
import Photo from "@/components/Photo";
import { Reveal } from "@/components/motion";
import { ArrowRight } from "@/components/icons";
import { useBrand, type BrandKey } from "@/lib/brand-context";

// Each sub-brand's own founding story — never mentions the other school,
// even though in reality they share one campus and one founding date.
const STORY: Record<BrandKey, { kicker: string; heading: string; para1: string; para2: string }> = {
  PRIMARY: {
    kicker: "Our Story",
    heading: "It began with a simple vision",
    para1:
      "Prime Rose Academy is a school given to raising and nurturing the prime of this generation. Here, learning is made as pleasant as the scent of roses. We have been blazing the trail for almost two decades, and our state and national achievements are a testament to the quality of our work.",
    para2:
      "Founded in the year 2009, Prime Rose Academy has distinguished itself and become reputable for standard and excellence — running a full Kindergarten, Nursery and Primary programme with modern classrooms, boarding facilities and school transport.",
  },
  SECONDARY: {
    kicker: "Our Story",
    heading: "It began with a simple vision",
    para1:
      "Unicorn Cosmopolitan College is a school given to raising and nurturing the prime of this generation. Excellence here is pursued with the strength of a unicorn. We have been blazing the trail for almost two decades, and our state and national achievements are a testament to the quality of our work.",
    para2:
      "Founded in the year 2009, Unicorn Cosmopolitan College has distinguished itself and become reputable for standard and excellence — running a full Junior and Senior Secondary programme with modern classrooms, boarding facilities and school transport.",
  },
};

// Each school's own photo, so pupils are always shown in their own uniform.
const STORY_IMAGE: Record<BrandKey, string> = {
  PRIMARY: "/images/prime-rose/hands-up-tall.jpg",
  SECONDARY: "/images/unicorn/classroom-tall.jpg",
};
// Old shared default saved by earlier versions of the CMS — treat as "not set".
const LEGACY_STORY_IMAGE = "/images/group pupils.png";

export default function AboutStory({ storyImage, ctaLabel }: { storyImage: string; ctaLabel: string }) {
  const { brand, config } = useBrand();
  const s = STORY[brand];
  const image = storyImage && storyImage !== LEGACY_STORY_IMAGE ? storyImage : STORY_IMAGE[brand];

  return (
    <section className="pr2p-section">
      <div className="pr2p-container">
        <div className="pr2p-grid-2" style={{ alignItems: "center" }}>
          <Reveal variant="left">
            <div>
              <span className="pr2p-kicker">{s.kicker}</span>
              <h2 className="pr2p-h2" style={{ marginBottom: 18 }}>{s.heading}</h2>
              <p style={{ color: "var(--duga-ink-2)", lineHeight: 1.8 }}>{s.para1}</p>
              <p style={{ color: "var(--duga-ink-2)", marginTop: 14, lineHeight: 1.8 }}>{s.para2}</p>
              <Link href="/apply" className="pr2-btn pr2-btn--solid" style={{ marginTop: 26 }}>
                {ctaLabel} <ArrowRight size={16} />
              </Link>
            </div>
          </Reveal>
          <Reveal variant="right" delay={100}>
            <Photo src={image}alt={`Pupils of ${config.name}`} ratio="tall" caption="Our campus family" className="pr2p-map-wrap" />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
