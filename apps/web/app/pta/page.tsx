import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import PtaList from "@/components/PtaList";
import { getPageContent } from "@/lib/site-data";
import { assertSitePage } from "@/lib/site-gate";

export const metadata: Metadata = {
  title: "Parent-Teacher Association",
  description:
    "Meet the PTA executive and follow the meetings of the Prime Rose and Unicorn Cosmopolitan Academy Parent-Teacher Association.",
};

export default async function PtaPage() {
  await assertSitePage("pta");
  const { page } = await getPageContent("pta");
  const heroTitle = String(page.heroTitle ?? "");
  const heroSubtitle = String(page.heroSubtitle ?? "");
  const executivesKicker = String(page.executivesKicker ?? "Our Executive");
  const executivesHeading = String(page.executivesHeading ?? "Meet the PTA executive");
  const joinText = String(page.joinText ?? "");

  return (
    <>
      <PageHero
        kicker="PTA"
        title={heroTitle}
        subtitle={heroSubtitle}
      />
      <section className="pr2p-section">
        <div className="pr2p-container">
          <div className="pr2p-head" style={{ textAlign: "left", margin: "0 0 36px" }}>
            <span className="pr2p-kicker">{executivesKicker}</span>
            <h2 className="pr2p-h2">{executivesHeading}</h2>
          </div>
          <PtaList />
          {joinText && (
            <div className="pr2p-card" style={{ marginTop: 32, background: "var(--duga-surface)" }}>
              <p style={{ margin: 0 }}>{joinText}</p>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
