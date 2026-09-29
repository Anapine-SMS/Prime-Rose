import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import TestimonialStack from "@/components/TestimonialStack";
import TestimonialBackdrop from "@/components/TestimonialBackdrop";
import { getSiteData, mergeContent } from "@/lib/site-data";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "Testimonials",
  description:
    "What parents and alumni say about Prime Rose and Unicorn Cosmopolitan Academy — real words from the Prime Rose family.",
};

export default async function TestimonialsPage() {
  await assertSitePage("testimonials");
  const { content: raw } = await getSiteData();
  const content = mergeContent(raw);
  const p = content.pages.testimonials ?? {};
  const heroTitle = String(p.heroTitle ?? "");
  const heroSubtitle = String(p.heroSubtitle ?? "");

  return (
    <>
      <PageHero
        kicker="Testimonials"
        title={heroTitle}
        subtitle={heroSubtitle}
      />

      <TestimonialBackdrop className="pr2p-section" innerClassName="pr2p-container">
        <TestimonialStack items={content.testimonials} />
      </TestimonialBackdrop>
    </>
  );
}
