import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import GalleryGrid from "@/components/GalleryGrid";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "Gallery",
  description: "Photos of campus life, events and students at Prime Rose Academy and Unicorn Cosmopolitan College, Akobo, Ibadan.",
};

// Every word and photo on this page comes from the portal's Website content
// editor (this school → Gallery page), with the built-in text as defaults.
export default async function GalleryPage() {
  await assertSitePage("gallery");
  return (
    <>
      <PageHero page="gallery" />
      <section className="pr2p-section">
        <div className="pr2p-container">
          <GalleryGrid />
        </div>
      </section>
    </>
  );
}
