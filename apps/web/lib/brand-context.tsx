"use client";

import { createContext, useContext, useState, useMemo, type ReactNode } from "react";

export type BrandKey = "PRIMARY" | "SECONDARY";

export interface BrandConfig {
  key: BrandKey;
  /** Full school name for this sub-brand — never mention the other brand */
  name: string;
  /** Short name used in nav/footer lockups */
  shortName: string;
  tagline: string;
  logo: string;
  levelsLabel: string;
  heroLines: string[];
  heroLead: string;
  /** Footer "about" blurb — this brand only, no cross-mentions */
  about: string;
  founded: number;
  path: string;
}

export const BRANDS: Record<BrandKey, BrandConfig> = {
  PRIMARY: {
    key: "PRIMARY",
    name: "Prime Rose Academy",
    shortName: "Prime Rose",
    tagline: "Knowledge and Integrity",
    logo: "/images/logo-prime-rose.png",
    levelsLabel: "Kindergarten · Nursery · Primary",
    heroLines: ["Prime Rose", "Academy"],
    heroLead:
      "Here, learning is made as pleasant as the scent of roses. A co-educational Kindergarten, Nursery and Primary school in Akobo, Ibadan, raising and nurturing the prime of this generation.",
    about:
      "Prime Rose Academy is a co-educational Kindergarten, Nursery and Primary school in Akobo, Ibadan — building strong foundations in literacy, numeracy and character since 2009.",
    founded: 2009,
    path: "/",
  },
  SECONDARY: {
    key: "SECONDARY",
    name: "Unicorn Cosmopolitan College",
    shortName: "Unicorn Cosmopolitan",
    tagline: "Godliness and Strength",
    logo: "/images/logo-unicorn.png",
    levelsLabel: "Secondary · JSS1 to SSS3",
    heroLines: ["Unicorn Cosmopolitan", "College"],
    heroLead:
      "Excellence pursued with the strength of a unicorn. A co-educational Secondary school in Akobo, Ibadan, preparing students for BECE, WAEC, NECO and beyond.",
    about:
      "Unicorn Cosmopolitan College is a co-educational Secondary school in Akobo, Ibadan — preparing students for national examinations and life since 2009.",
    founded: 2009,
    path: "/secondary",
  },
};

const BrandContext = createContext<{ brand: BrandKey; setBrand: (b: BrandKey) => void } | null>(null);

// Defaults to Prime Rose (Primary) on every fresh load — switching sections
// is a deliberate click, not something that persists across visits.
export function BrandProvider({ children }: { children: ReactNode }) {
  const [brand, setBrand] = useState<BrandKey>("PRIMARY");
  const value = useMemo(() => ({ brand, setBrand }), [brand]);
  return (
    <BrandContext.Provider value={value}>
      <div data-brand={brand === "SECONDARY" ? "secondary" : "primary"}>{children}</div>
    </BrandContext.Provider>
  );
}

export function useBrand() {
  const ctx = useContext(BrandContext);
  if (!ctx) throw new Error("useBrand must be used within BrandProvider");
  return { ...ctx, config: BRANDS[ctx.brand] };
}

// Renders its children only when the given brand is the one currently
// selected — lets a server-rendered page fetch both schools' content once
// and have the client show only the relevant half, instead of duplicating
// data-fetching per brand or hiding everything behind a loading flash.
export function BrandOnly({ brand, children }: { brand: BrandKey; children: ReactNode }) {
  const { brand: current } = useBrand();
  if (current !== brand) return null;
  return <>{children}</>;
}

// Testimonials are shared CMS content (not split per sub-brand), so a quote
// naming one school by name (e.g. "Prime Rose Academy") must never surface
// on the other school's pages. Drops anything naming the OTHER brand.
export function useBrandTestimonials<T extends { quote: string; name?: string; role?: string }>(items: T[]): T[] {
  const { brand } = useBrand();
  const otherName = brand === "PRIMARY" ? "unicorn" : "prime rose";
  return items.filter((t) => !t.quote.toLowerCase().includes(otherName));
}
