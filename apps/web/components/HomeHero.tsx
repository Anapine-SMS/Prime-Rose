"use client";

import Link from "next/link";
import Photo from "@/components/Photo";
import { HeroHeadline } from "@/components/motion";
import HeroIntro from "@/components/HeroIntro";
import HeroVideoCarousel from "@/components/HeroVideoCarousel";
import { ArrowRight } from "@/components/icons";
import { useBrand } from "@/lib/brand-context";
import type { SiteStat } from "@/lib/site-data";

const PHOTOS = {
  PRIMARY: {
    main: { src: "/images/prime-rose/pupil-portrait-tall.jpg", alt: "A Prime Rose Academy pupil", caption: "Primary · Nursery to P6" },
    second: { src: "/images/prime-rose/hands-up-class.jpg", alt: "Prime Rose Academy pupils", caption: "Life at Prime Rose" },
  },
  SECONDARY: {
    main: { src: "/images/unicorn/student-portrait-tall.jpg", alt: "A Unicorn Cosmopolitan College student", caption: "Secondary · JSS1 to SSS3" },
    second: { src: "/images/unicorn/playground.jpg", alt: "Unicorn Cosmopolitan College students", caption: "Life at Unicorn Cosmopolitan" },
  },
} as const;

export default function HomeHero({ eyebrow, stats }: { eyebrow: string; stats: SiteStat[] }) {
  const { brand, config } = useBrand();
  const photos = PHOTOS[brand];

  return (
    <section className="mkt-hero">
      <HeroVideoCarousel />
      <div className="mkt-blob mkt-blob--1" aria-hidden="true" />
      <div className="mkt-blob mkt-blob--2" aria-hidden="true" />
      <div className="mkt-container">
        <div className="mkt-hero-copy">
          <HeroIntro eyebrow={eyebrow} show="eyebrow" />
          <h1>
            <HeroHeadline lines={config.heroLines} accent={config.heroLines[config.heroLines.length - 1]} />
          </h1>
          <HeroIntro lead={config.heroLead} stats={stats} show="details" />
          <div className="mkt-hero-cta mkt-fade-in mkt-fade-in--3">
            <Link href="/apply" className="duga-btn duga-btn--primary duga-btn--lg duga-btn--arrow">
              Apply for Admission <ArrowRight size={17} className="mkt-arrow" />
            </Link>
            <Link href="/academics" className="duga-btn duga-btn--outline duga-btn--lg duga-btn--arrow">
              Explore Academics <ArrowRight size={17} className="mkt-arrow" />
            </Link>
          </div>
        </div>
        <div className="mkt-hero-photos mkt-fade-in mkt-fade-in--5" aria-label={`Life at ${config.name}`}>
          <Photo src={photos.main.src} alt={photos.main.alt} ratio="portrait" caption={photos.main.caption} className="mkt-hero-main-photo" />
          <Photo src={photos.second.src} alt={photos.second.alt} ratio="wide" caption={photos.second.caption} className="mkt-hero-photo-2" />
        </div>
      </div>
    </section>
  );
}
