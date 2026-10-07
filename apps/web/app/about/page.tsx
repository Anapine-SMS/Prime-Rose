import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import AboutContent from "@/components/pages/AboutContent";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "About Us",
  description: "The story, mission and values of Prime Rose Academy and Unicorn Cosmopolitan College, Akobo, Ibadan.",
};

// Every word and photo on this page comes from the portal's Website content
// editor (this school → About Us page), with the built-in text as defaults.
export default async function AboutPage() {
  await assertSitePage("about");
  return (
    <>
      <PageHero page="about" />
      <AboutContent />
    </>
  );
}
