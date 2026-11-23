import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import GraduatesContent from "@/components/pages/GraduatesContent";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "Our Graduates",
  description: "Celebrating the graduates of Prime Rose Academy and Unicorn Cosmopolitan College — their results, their stories and their next chapters.",
};

// Every word and photo on this page comes from the portal's Website content
// editor (this school → Our Graduates page), with the built-in text as defaults.
export default async function GraduatesPage() {
  await assertSitePage("graduates");
  return (
    <>
      <PageHero page="graduates" />
      <GraduatesContent />
    </>
  );
}
