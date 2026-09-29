"use client";

import type { SiteContentData } from "@/lib/site-data";
import { useBrandTestimonials } from "@/lib/brand-context";
import TestimonialCarousel from "@/components/TestimonialCarousel";

export default function TestimonialStack({ items: allItems }: { items: SiteContentData["testimonials"] }) {
  const items = useBrandTestimonials(allItems);
  return <TestimonialCarousel items={items} />;
}
