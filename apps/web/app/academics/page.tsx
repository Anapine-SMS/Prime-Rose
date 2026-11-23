import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import AcademicsContent from "@/components/pages/AcademicsContent";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "Academics",
  description: "Overview of the Primary and Secondary academic programmes at Prime Rose Academy and Unicorn Cosmopolitan College, Akobo, Ibadan.",
};

// Every word and photo on this page comes from the portal's Website content
// editor (this school → Academics page), with the built-in text as defaults.
export default async function AcademicsPage() {
  await assertSitePage("academics");
  return (
    <>
      <PageHero page="academics" />
      <AcademicsContent />
    </>
  );
}
