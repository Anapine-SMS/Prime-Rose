import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import NewsList from "@/components/NewsList";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "News & Announcements",
  description: "Latest news, announcements, achievements and updates from Prime Rose Academy and Unicorn Cosmopolitan College.",
};

// Every word and photo on this page comes from the portal's Website content
// editor (this school → News & Announcements page), with the built-in text as defaults.
export default async function NewsPage() {
  await assertSitePage("news");
  return (
    <>
      <PageHero page="news" />
      <section className="pr2p-section">
        <div className="pr2p-container">
          <NewsList />
        </div>
      </section>
    </>
  );
}
