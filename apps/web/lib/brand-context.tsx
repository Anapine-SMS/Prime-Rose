"use client";

import { createContext, useContext, useEffect, useState, useMemo, type ReactNode } from "react";
import { blockText, normalizeSiteBlocks, type BlockSection, type SiteBlocks } from "@duga/core";
import { portalUrl } from "@/lib/content";

export type BrandKey = "PRIMARY" | "SECONDARY";

export interface BrandConfig {
  key: BrandKey;
  /** Full school name for this sub-brand — never mention the other brand */
  name: string;
  /** Short name used in nav/footer lockups */
  shortName: string;
  tagline: string;
  logo: string;
  /** Footer "about" blurb — this brand only, no cross-mentions */
  about: string;
}

const SiteBlocksContext = createContext<SiteBlocks | null>(null);
const BrandContext = createContext<{ brand: BrandKey; setBrand: (b: BrandKey) => void } | null>(null);

const DEFAULT_BLOCKS = normalizeSiteBlocks(null);

// Defaults to Prime Rose (Primary) on every fresh load — switching sections
// is a deliberate click, not something that persists across visits. The
// website's editable content (both schools) is fetched once by the root
// layout and handed down here, so any component can read its own section.
export function BrandProvider({ children, blocks, sectionLogos }: { children: ReactNode; blocks?: SiteBlocks; sectionLogos?: { PRIMARY?: string | null; SECONDARY?: string | null } }) {
  const [brand, setBrand] = useState<BrandKey>("PRIMARY");
  // ?school=unicorn (used by the portal's "View page" link) opens that school.
  useEffect(() => {
    const school = new URLSearchParams(window.location.search).get("school")?.toLowerCase();
    if (school === "unicorn" || school === "secondary") setBrand("SECONDARY");
  }, []);
  const value = useMemo(() => ({ brand, setBrand }), [brand]);
  const configuredBlocks = useMemo(() => {
    if (!blocks || (!sectionLogos?.PRIMARY && !sectionLogos?.SECONDARY)) return blocks ?? DEFAULT_BLOCKS;
    return {
      ...blocks,
      PRIMARY: {
        ...blocks.PRIMARY,
        site: {
          ...blocks.PRIMARY.site,
          identity: { hidden: blocks.PRIMARY.site?.identity?.hidden ?? false, values: { ...blocks.PRIMARY.site?.identity?.values, logo: sectionLogos.PRIMARY || blockText(blocks.PRIMARY.site?.identity, "logo") } },
        },
      },
      SECONDARY: {
        ...blocks.SECONDARY,
        site: {
          ...blocks.SECONDARY.site,
          identity: { hidden: blocks.SECONDARY.site?.identity?.hidden ?? false, values: { ...blocks.SECONDARY.site?.identity?.values, logo: sectionLogos.SECONDARY || blockText(blocks.SECONDARY.site?.identity, "logo") } },
        },
      },
    };
  }, [blocks, sectionLogos]);
  return (
    <SiteBlocksContext.Provider value={configuredBlocks}>
      <BrandContext.Provider value={value}>
        <div data-brand={brand === "SECONDARY" ? "secondary" : "primary"}>{children}</div>
      </BrandContext.Provider>
    </SiteBlocksContext.Provider>
  );
}

function brandConfig(blocks: SiteBlocks, brand: BrandKey): BrandConfig {
  const site = blocks[brand].site ?? {};
  return {
    key: brand,
    name: blockText(site.identity, "name"),
    shortName: blockText(site.identity, "shortName"),
    tagline: blockText(site.identity, "tagline"),
    logo: blockText(site.identity, "logo"),
    about: blockText(site.footer, "about"),
  };
}

export function useBrand() {
  const ctx = useContext(BrandContext);
  const blocks = useContext(SiteBlocksContext) ?? DEFAULT_BLOCKS;
  if (!ctx) throw new Error("useBrand must be used within BrandProvider");
  return { ...ctx, config: brandConfig(blocks, ctx.brand) };
}

/** Both schools' names/logos — for the school switcher. */
export function useBrandConfigs(): Record<BrandKey, BrandConfig> {
  const blocks = useContext(SiteBlocksContext) ?? DEFAULT_BLOCKS;
  return { PRIMARY: brandConfig(blocks, "PRIMARY"), SECONDARY: brandConfig(blocks, "SECONDARY") };
}

/** The current school's content for one page, keyed by section id. */
export function usePageBlocks(page: string): Record<string, BlockSection> {
  const { brand } = useBrand();
  const blocks = useContext(SiteBlocksContext) ?? DEFAULT_BLOCKS;
  return blocks[brand][page] ?? {};
}

/** The current school's content for one section; null when hidden. */
export function useBlock(page: string, section: string): BlockSection | null {
  const s = usePageBlocks(page)[section];
  return s && !s.hidden ? s : null;
}

/** Resolve an editor link value ("portal", "/apply", "https://…") to an href. */
export function resolveLink(link: string, fallback = "/"): string {
  const value = link || fallback;
  return value === "portal" ? portalUrl : value;
}

/** True when a link leaves the website (opens in a new tab). */
export function isExternalLink(href: string): boolean {
  return /^https?:\/\//i.test(href);
}

// Renders its children only when the given brand is the one currently
// selected.
export function BrandOnly({ brand, children }: { brand: BrandKey; children: ReactNode }) {
  const { brand: current } = useBrand();
  if (current !== brand) return null;
  return <>{children}</>;
}
