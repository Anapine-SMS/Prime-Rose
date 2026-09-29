"use client";

import PageHero from "@/components/PageHero";
import { useBrand } from "@/lib/brand-context";

// The CMS hero copy is shared, but each sub-brand needs its own wording so
// the two academics pages don't read like the exact same page recoloured.
const COPY = {
  PRIMARY: {
    title: "From first steps to final exams",
    subtitle: "Structured, standards-based programmes for Nursery to Grade 5 — building strong foundations, one step at a time.",
  },
  SECONDARY: {
    title: "Rigorous academics, real results",
    subtitle: "A structured JSS–SSS curriculum built for BECE, WAEC, NECO and JAMB — sat at accredited centres.",
  },
} as const;

export default function AcademicsPageHero() {
  const { brand } = useBrand();
  const copy = COPY[brand];
  return <PageHero kicker="Academics" title={copy.title} subtitle={copy.subtitle} />;
}
