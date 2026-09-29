"use client";

import type { ReactNode } from "react";
import { AutoPhotoCarousel } from "@/components/PhotoCarousel";
import { useBrand, type BrandKey } from "@/lib/brand-context";

// Each school's testimonials roll over photos of its own pupils only.
const PHOTOS: Record<BrandKey, string[]> = {
  PRIMARY: [
    "/images/prime-rose/handprint-joy.jpg",
    "/images/prime-rose/classroom-clapping.jpg",
    "/images/prime-rose/hands-up-class.jpg",
    "/images/prime-rose/reading-class.jpg",
    "/images/prime-rose/music-lesson.jpg",
  ],
  SECONDARY: [
    "/images/unicorn/classroom.jpg",
    "/images/unicorn/students-chatting.jpg",
    "/images/unicorn/playground.jpg",
    "/images/unicorn/computer-lab-2.jpg",
    "/images/unicorn/playground-2.jpg",
  ],
};

/** Section wrapper: rolling photo background + dark scrim behind testimonials. */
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
  return (
    <section className={`${className} t-backdrop`}>
      <AutoPhotoCarousel key={brand} images={PHOTOS[brand]} interval={3500} />
      <div className="t-backdrop__scrim" aria-hidden="true" />
      <div className={`${innerClassName} t-backdrop__inner`}>{children}</div>
    </section>
  );
}
