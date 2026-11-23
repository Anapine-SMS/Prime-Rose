import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import AdmissionsContent from "@/components/pages/AdmissionsContent";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "Admissions",
  description: "How to apply to Prime Rose Academy and Unicorn Cosmopolitan College — online application, requirements, assessment and resumption.",
};

// Every word and photo on this page comes from the portal's Website content
// editor (this school → Admissions page), with the built-in text as defaults.
export default async function AdmissionsPage() {
  await assertSitePage("admissions");
  return (
    <>
      <PageHero page="admissions" />
      <AdmissionsContent />
    </>
  );
}
