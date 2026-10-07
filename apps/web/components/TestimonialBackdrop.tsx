"use client";

import type { ReactNode } from "react";
import { AutoPhotoCarousel } from "@/components/PhotoCarousel";
import type { TestimonialItem } from "@/components/TestimonialCarousel";
import { useBrand, usePageBlocks } from "@/lib/brand-context";
import { blockCards, cardText } from "@duga/core";

/** The current school's testimonials, as edited on its Testimonials page. */
export function useTestimonials(): TestimonialItem[] {
  const page = usePageBlocks("testimonials");
  return blockCards(page.quotes, "cards")
    .map((c) => ({ quote: cardText(c, "text"), name: cardText(c, "title"), role: cardText(c, "subtitle") }))
    .filter((q) => q.quote.trim());
}

/** Section wrapper: rolling photo background (the school's own photos) + dark scrim behind testimonials. */
export default function TestimonialBackdrop({
  className,
  innerClassName,
  children,
}: {
  className: string;
  innerClassName: string;
  children: ReactNode;
}) {
  const { brand } = useBrand();
  const page = usePageBlocks("testimonials");
  const photos = blockCards(page.backdrop, "photos").map((c) => cardText(c, "image")).filter(Boolean);
  return (
    <section className={`${className} t-backdrop`}>
      {photos.length > 0 && <AutoPhotoCarousel key={brand} images={photos} interval={3500} />}
      <div className="t-backdrop__scrim" aria-hidden="true" />
      <div className={`${innerClassName} t-backdrop__inner`}>{children}</div>
    </section>
  );
}
