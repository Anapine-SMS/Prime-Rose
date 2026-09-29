import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import { Reveal } from "@/components/motion";
import GraduatesIntro from "@/components/GraduatesIntro";
import { getPageContent } from "@/lib/site-data";
import { assertSitePage } from "@/lib/site-gate";
import { BrandOnly } from "@/lib/brand-context";
import type { PageCard } from "@duga/core";

export const metadata: Metadata = {
  title: "Our Graduates",
  description:
    "Celebrating the graduates of Prime Rose and Unicorn Cosmopolitan Academy — their results, their stories and their next chapters.",
};

function cards(value: unknown): PageCard[] {
  return Array.isArray(value) ? (value as PageCard[]) : [];
}

export default async function GraduatesPage() {
  await assertSitePage("graduates");
  const { page } = await getPageContent("graduates");
  const heroTitle = String(page.heroTitle ?? "");
  const heroSubtitle = String(page.heroSubtitle ?? "");
  const alumniKicker = String(page.alumniKicker ?? "");
  const alumniHeading = String(page.alumniHeading ?? "");
  const graduateStats = cards(page.statsCards);
  const graduates = cards(page.graduateCards);
  const alumniVoices = cards(page.voiceCards);

  return (
    <>
      <PageHero
        kicker="Our Graduates"
        title={heroTitle}
        subtitle={heroSubtitle}
      />

      {/* ============ STATS ============ */}
      {/* WAEC/university stats describe Secondary leavers only — not shown for Prime Rose. */}
      <BrandOnly brand="SECONDARY">
        <section className="pr2p-section" style={{ paddingBottom: 0 }}>
          <div className="pr2p-container">
            <div className="pr2p-stat-band">
              {graduateStats.map((s) => (
                <div className="pr2p-stat-band__item" key={s.id}>
                  <strong>{s.title}</strong>
                  <span>{s.subtitle}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </BrandOnly>

      {/* ============ RECENT GRADUATES ============ */}
      <section className="pr2p-section">
        <div className="pr2p-container">
          <GraduatesIntro />

          {/* These cards (SSS results, WAEC, university placement) describe Secondary
              leavers only — Prime Rose (Nursery/Primary) has no equivalent CMS content
              yet, so it gets an honest placeholder instead of Unicorn's data. */}
          <BrandOnly brand="SECONDARY">
            <div className="pr2p-grid-3" style={{ rowGap: 20 }}>
              {graduates.map((g, i) => (
                <Reveal key={g.id} delay={i * 60}>
                  <div className="pr2p-graduate">
                    <div className="pr2p-graduate__avatar" aria-hidden="true">
                      {(g.title ?? "")
                        .split(" ")
                        .map((w) => w[0])
                        .slice(0, 2)
                        .join("")}
                    </div>
                    <div>
                      <h3>{g.title}</h3>
                      <div className="pr2p-graduate__meta">{g.subtitle}</div>
                      <p>{g.text}</p>
                      {g.meta && <div className="pr2p-graduate__uni">→ {g.meta}</div>}
                    </div>
                  </div>
                </Reveal>
              ))}
            </div>
          </BrandOnly>
          <BrandOnly brand="PRIMARY">
            <div className="pr2p-card" style={{ textAlign: "center", maxWidth: 560, margin: "0 auto" }}>
              <p style={{ margin: 0 }}>Our Grade 6 leavers&rsquo; spotlight is coming soon — check back shortly.</p>
            </div>
          </BrandOnly>
        </div>
      </section>

      {/* ============ ALUMNI VOICES ============ */}
      <BrandOnly brand="SECONDARY">
        <section className="pr2p-section pr2p-section--soft">
          <div className="pr2p-container">
            <div className="pr2p-head">
              <span className="pr2p-kicker">{alumniKicker}</span>
              <h2 className="pr2p-h2">
                {alumniHeading}
              </h2>
            </div>
            <div className="pr2p-grid-3">
              {alumniVoices.map((v, i) => (
                <Reveal key={v.id} delay={i * 80}>
                  <figure className="pr2p-quote">
                    <blockquote>&ldquo;{v.text}&rdquo;</blockquote>
                    <footer>
                      <strong>{v.title}</strong>
                      <span>{v.subtitle}</span>
                    </footer>
                  </figure>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      </BrandOnly>
    </>
  );
}
