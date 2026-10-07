"use client";

import Link from "next/link";
import type { CSSProperties, ReactElement, ReactNode } from "react";
import { Reveal } from "@/components/motion";
import { resolveLink, isExternalLink } from "@/lib/brand-context";
import {
  Cap, Book, Users, Trophy, Target, Shield, Spark, Leaf, Home, Monitor, Beaker, Globe, Heart, Ruler, Bus, Quote,
  type IconProps,
} from "@/components/icons";

const ICONS: Record<string, (p: IconProps) => ReactElement> = {
  Cap, Book, Users, Trophy, Target, Shield, Spark, Leaf, Home, Monitor, Beaker, Globe, Heart, Ruler, Bus, Quote,
};

/** The icon chosen for a card in the editor (falls back to a shield). */
export function BlockIcon({ name, size = 22 }: { name: string; size?: number }) {
  const Icon = ICONS[name] ?? Shield;
  return <Icon size={size} />;
}

/** A link from the editor: internal pages use client navigation, outside links open a new tab. */
export function BlockLink({
  link,
  fallback = "/",
  className,
  style,
  children,
}: {
  link: string;
  fallback?: string;
  className?: string;
  style?: CSSProperties;
  children: ReactNode;
}) {
  const href = resolveLink(link, fallback);
  if (isExternalLink(href)) {
    return (
      <a href={href} target="_blank" rel="noopener noreferrer" className={className} style={style}>
        {children}
      </a>
    );
  }
  return (
    <Link href={href} className={className} style={style}>
      {children}
    </Link>
  );
}

/** Kicker + heading (+ optional lead) used at the top of most sections. */
export function SectionHead({ kicker, heading, text, style }: { kicker?: string; heading?: string; text?: string; style?: CSSProperties }) {
  if (!kicker && !heading && !text) return null;
  return (
    <div className="pr2p-head" style={style}>
      <Reveal>
        {kicker && <span className="pr2p-kicker">{kicker}</span>}
        {heading && <h2 className="pr2p-h2">{heading}</h2>}
        {text && <p className="pr2p-lead">{text}</p>}
      </Reveal>
    </div>
  );
}
