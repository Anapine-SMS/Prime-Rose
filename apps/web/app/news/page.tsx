import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import NewsList from "@/components/NewsList";
import { getPageContent } from "@/lib/site-data";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "News & Announcements",
  description:
    "Latest news, announcements, achievements and updates from Prime Rose and Unicorn Cosmopolitan Academy.",
};

export default async function NewsPage() {
  await assertSitePage("news");
  const { page } = await getPageContent("news");
  const heroTitle = String(page.heroTitle ?? "");
  const heroSubtitle = String(page.heroSubtitle ?? "");

  return (
    <>
      <PageHero
        kicker="News & Announcements"
        title={heroTitle}
        subtitle={heroSubtitle}
      />
      <section className="pr2p-section">
        <div className="pr2p-container">
          <NewsList />
        </div>
      </section>
    </>
  );
}
