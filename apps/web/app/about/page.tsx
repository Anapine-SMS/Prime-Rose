import type { Metadata } from "next";
import Link from "next/link";
import PageHero from "@/components/PageHero";
import { Reveal } from "@/components/motion";
import { ArrowRight } from "@/components/icons";
import { getPageContent } from "@/lib/site-data";
import { assertSitePage } from "@/lib/site-gate";
import AboutStory from "@/components/AboutStory";
import MissionVisionDeck from "@/components/MissionVisionDeck";
import FounderMessage from "@/components/FounderMessage";
import BrandAccreditation from "@/components/BrandAccreditation";
import { Shield } from "@/components/icons";
import type { PageCard } from "@duga/core";

function cards(value: unknown): PageCard[] {
  return Array.isArray(value) ? (value as PageCard[]) : [];
}

export default async function AboutPage() {
  await assertSitePage("about");
  const { page } = await getPageContent("about");
  const heroTitle = String(page.heroTitle ?? "");
  const heroSubtitle = String(page.heroSubtitle ?? "");
  const missionHeading = String(page.missionHeading ?? "");
  const missionText = String(page.missionText ?? "");
  const visionHeading = String(page.visionHeading ?? "");
  const visionText = String(page.visionText ?? "");
  const valuesKicker = String(page.valuesKicker ?? "");
  const valuesHeading = String(page.valuesHeading ?? "");
  const founderKicker = String(page.founderKicker ?? "");
  const founderHeading = String(page.founderHeading ?? "");
  const founderMessage = String(page.founderMessage ?? "");
  const founderName = String(page.founderName ?? "");
  const founderTitle = String(page.founderTitle ?? "");
  const founderImage = String(page.founderImage ?? "");
  const accreditKicker = String(page.accreditKicker ?? "");
  const accreditHeading = String(page.accreditHeading ?? "");
  const ctaLabel = String(page.ctaLabel ?? "");
  const storyImage = String(page.storyImage ?? "");
  const values = cards(page.valuesCards);
  const accreditations = cards(page.accreditCards);

  return (
    <>
      <PageHero
        kicker="About"
        title={heroTitle}
        subtitle={heroSubtitle}
      />

      {/* Story — brand-specific text, never mentions the other sub-brand */}
      <AboutStory storyImage={storyImage} ctaLabel={ctaLabel} />

      {/* Mission / Vision — a stacked card deck, click "next" to flip between them */}
      <section className="pr2p-section pr2p-section--soft">
        <div className="pr2p-container">
          <div className="pr2p-grid-2" style={{ alignItems: "center" }}>
            <Reveal>
              <div>
                <span className="pr2p-kicker">Our Purpose</span>
                <h2 className="pr2p-h2" style={{ marginBottom: 14 }}>What drives us, every day</h2>
                <p className="pr2p-lead">Our vision and mission, side by side — tap the arrow to flip between them.</p>
              </div>
            </Reveal>
            <Reveal delay={100}>
              <MissionVisionDeck
                visionHeading={visionHeading}
                visionText={visionText}
                missionHeading={missionHeading}
                missionText={missionText}
              />
            </Reveal>
          </div>
        </div>
      </section>

      {/* Values */}
      <section className="pr2p-section">
        <div className="pr2p-container">
          <div className="pr2p-head">
            <Reveal>
              <span className="pr2p-kicker">{valuesKicker}</span>
              <h2 className="pr2p-h2">{valuesHeading}</h2>
            </Reveal>
          </div>
          <div className="pr2p-value-grid">
            {values.map((v, i) => (
              <Reveal key={v.id} delay={i * 80}>
                <div className="pr2p-value-card">
                  <div className="pr2p-value-card__icon"><Shield size={22} /></div>
                  <h3>{v.title}</h3>
                  <p>{v.text}</p>
                </div>
              </Reveal>
            ))}
          </div>
        </div>
      </section>

      {/* Founder's message */}
      <section className="pr2p-section pr2p-section--soft">
        <div className="pr2p-container" style={{ maxWidth: 760 }}>
          <Reveal>
            <FounderMessage
              kicker={founderKicker}
              heading={founderHeading}
              message={founderMessage}
              name={founderName}
              title={founderTitle}
              image={founderImage}
            />
          </Reveal>
        </div>
      </section>

      {/* Accreditation */}
      <section className="pr2p-section">
        <div className="pr2p-container">
          <div className="pr2p-head">
            <Reveal>
              <span className="pr2p-kicker">{accreditKicker}</span>
              <h2 className="pr2p-h2">{accreditHeading}</h2>
            </Reveal>
          </div>
          <Reveal delay={80}>
            <BrandAccreditation items={accreditations} />
          </Reveal>
          <Reveal>
            <div style={{ textAlign: "center", marginTop: 44 }}>
              <Link href="/apply" className="pr2-btn pr2-btn--solid">
                {ctaLabel} <ArrowRight size={17} />
              </Link>
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
