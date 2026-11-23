import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import { PtaContent } from "@/components/pages/SmallPages";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "Parent-Teacher Association",
  description: "Meet the PTA executive and follow the meetings of the Prime Rose Academy and Unicorn Cosmopolitan College Parent-Teacher Association.",
};

// Every word and photo on this page comes from the portal's Website content
// editor (this school → Parent-Teacher Association page), with the built-in text as defaults.
export default async function PtaPage() {
  await assertSitePage("pta");
  return (
    <>
      <PageHero page="pta" />
      <PtaContent />
    </>
  );
}
