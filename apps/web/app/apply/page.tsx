import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import ApplyContent from "@/components/pages/ApplyContent";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "Apply for Admission",
  description: "Apply online for admission to Prime Rose Academy and Unicorn Cosmopolitan College, Akobo, Ibadan.",
};

// Every word and photo on this page comes from the portal's Website content
// editor (this school → Apply for Admission page), with the built-in text as defaults.
export default async function ApplyPage() {
  await assertSitePage("apply");
  return (
    <>
      <PageHero page="apply" />
      <ApplyContent />
    </>
  );
}
