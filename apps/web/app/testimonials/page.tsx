import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import { TestimonialsContent } from "@/components/pages/SmallPages";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "Testimonials",
  description: "What parents and alumni say about Prime Rose Academy and Unicorn Cosmopolitan College.",
};

// Every word and photo on this page comes from the portal's Website content
// editor (this school → Testimonials page), with the built-in text as defaults.
export default async function TestimonialsPage() {
  await assertSitePage("testimonials");
  return (
    <>
      <PageHero page="testimonials" />
      <TestimonialsContent />
    </>
  );
}
