import type { Metadata } from "next";
import Link from "next/link";
import AcademicsPageHero from "@/components/AcademicsPageHero";
import Photo from "@/components/Photo";
import { Reveal } from "@/components/motion";
import { getPageContent } from "@/lib/site-data";
import { assertSitePage } from "@/lib/site-gate";
import { ArrowRight } from "@/components/icons";
import { BrandOnly } from "@/lib/brand-context";
import SubjectsGrid from "@/components/SubjectsGrid";
import BeyondClassroom from "@/components/BeyondClassroom";
import type { PageCard } from "@duga/core";

export const metadata: Metadata = {
  title: "Academics",
  description:
    "Overview of the Primary and Secondary academic programmes at Prime Rose and Unicorn Cosmopolitan Academy, Akobo, Ibadan.",
};

function cards(value: unknown): PageCard[] {
  return Array.isArray(value) ? (value as PageCard[]) : [];
}

const SUBJECTS_PRIMARY = [
  "English Studies", "Mathematics", "Basic Science", "Computer Studies",
  "Social Studies", "Civic Education", "Christian Religious Studies", "Quantitative & Verbal Reasoning",
  "Creative Arts", "Physical & Health Education", "Coding & Robotics",
];

const SUBJECTS_JSS = [
  "English Language", "Mathematics", "Basic Science", "Basic Technology", "Computer Studies",
  "Social Studies", "Civic Education", "CRS", "Business Studies", "Fine Arts", "Physical & Health Education",
  "Coding & Robotics",
];

const SUBJECTS_SSS = [
  "English Language", "Mathematics", "Biology", "Physics", "Chemistry", "Further Mathematics",
  "Economics", "Commerce", "Literature-in-English", "Government", "CRS", "Geography", "Computer Studies",
  "Coding & Robotics",
];

function strList(value: string | string[] | PageCard[] | undefined, fallback: string[]): string[] {
  return Array.isArray(value) && value.length > 0 && typeof value[0] === "string" ? (value as string[]) : fallback;
}

function ProgramCards({ programs, delayBase }: { programs: PageCard[]; delayBase: number }) {
  return (
    <div className="pr2p-grid-3">
      {programs.map((p, i) => (
        <Reveal key={p.id} delay={delayBase + i * 90}>
          <div className="pr2p-card">
            <span className="pr2p-tag">{p.subtitle}</span>
            <h3>{p.title}</h3>
            <ul className="pr2p-check-list" style={{ marginTop: 14 }}>
              {(p.list ?? []).map((pt) => (
                <li key={pt}>{pt}</li>
              ))}
            </ul>
          </div>
        </Reveal>
      ))}
    </div>
  );
}

export default async function AcademicsPage() {
  await assertSitePage("academics");
  const { page } = await getPageContent("academics");
  const primaryKicker = String(page.primaryKicker ?? "");
  const primaryHeading = String(page.primaryHeading ?? "");
  const primaryText = String(page.primaryText ?? "");
  const secondaryKicker = String(page.secondaryKicker ?? "");
  const secondaryHeading = String(page.secondaryHeading ?? "");
  const secondaryText = String(page.secondaryText ?? "");
  const subjectsKicker = String(page.subjectsKicker ?? "");
  const subjectsHeading = String(page.subjectsHeading ?? "");
  const subjectsPrimary = strList(page.subjectsPrimary, SUBJECTS_PRIMARY);
  const subjectsJss = strList(page.subjectsJss, SUBJECTS_JSS);
  const subjectsSss = strList(page.subjectsSss, SUBJECTS_SSS);
  const extraKicker = String(page.extraKicker ?? "");
  const extraHeading = String(page.extraHeading ?? "");
  const extraText = String(page.extraText ?? "");
  const ctaKicker = String(page.ctaKicker ?? "");
  const ctaHeading = String(page.ctaHeading ?? "");
  const ctaLabel = String(page.ctaLabel ?? "");
  const primaryPrograms = cards(page.primaryProgramCards);
  const secondaryPrograms = cards(page.secondaryProgramCards);
  const primaryImage1 = String(page.primaryImage1 ?? "") || "/images/prime-rose/hands-up-class.jpg";
  const primaryImage2 = String(page.primaryImage2 ?? "") || "/images/prime-rose/writing-class.jpg";
  const secondaryImage1 = String(page.secondaryImage1 ?? "") || "/images/unicorn/classroom.jpg";
  const secondaryImage2 = String(page.secondaryImage2 ?? "") || "/images/unicorn/computer-lab.jpg";
  const extraImage1 = String(page.extraImage1 ?? "") || "/images/unicorn/flying-colours.jpg";
  const extraImage2 = String(page.extraImage2 ?? "") || "/images/unicorn/students-laughing.jpg";

  return (
    <>
      <AcademicsPageHero />

      {/* Primary — Prime Rose Academy only */}
      <BrandOnly brand="PRIMARY">
        <section className="pr2p-section" id="primary">
          <div className="pr2p-container">
            <div className="pr2p-head">
              <Reveal>
                <span className="pr2p-kicker">{primaryKicker}</span>
                <h2 className="pr2p-h2">{primaryHeading}</h2>
                <p className="pr2p-lead">{primaryText}</p>
              </Reveal>
            </div>
            <ProgramCards programs={primaryPrograms} delayBase={0} />
            <Reveal delay={80}>
              <div className="pr2p-grid-2" style={{ marginTop: 40 }}>
                <div className="pr2p-map-wrap"><Photo src={primaryImage1} alt="Primary pupils raising their hands" ratio="wide" caption="Engaged, eager learners" fit /></div>
                <div className="pr2p-map-wrap"><Photo src={primaryImage2} alt="A primary pupil concentrating" ratio="wide" caption="Focused learning" fit /></div>
              </div>
            </Reveal>
          </div>
        </section>
      </BrandOnly>

      {/* Secondary — Unicorn Cosmopolitan College only */}
      <BrandOnly brand="SECONDARY">
        <section className="pr2p-section pr2p-section--soft" id="secondary">
          <div className="pr2p-container">
            <div className="pr2p-head">
              <Reveal>
                <span className="pr2p-kicker">{secondaryKicker}</span>
                <h2 className="pr2p-h2">{secondaryHeading}</h2>
                <p className="pr2p-lead">{secondaryText}</p>
              </Reveal>
            </div>
            <ProgramCards programs={secondaryPrograms} delayBase={0} />
            <Reveal delay={80}>
              <div className="pr2p-grid-2" style={{ marginTop: 40 }}>
                <div className="pr2p-map-wrap"><Photo src={secondaryImage1} alt="A secondary student reading" ratio="wide" caption="Independent study" fit /></div>
                <div className="pr2p-map-wrap"><Photo src={secondaryImage2} alt="A secondary school girl" ratio="wide" caption="Ambition, daily" fit /></div>
              </div>
            </Reveal>
          </div>
        </section>
      </BrandOnly>

      {/* Subjects offered — only the columns relevant to the selected school */}
      <section className="pr2p-section">
        <div className="pr2p-container">
          <div className="pr2p-head">
            <Reveal>
              <span className="pr2p-kicker">{subjectsKicker}</span>
              <h2 className="pr2p-h2">{subjectsHeading}</h2>
            </Reveal>
          </div>
          <SubjectsGrid primary={subjectsPrimary} jss={subjectsJss} sss={subjectsSss} />
        </div>
      </section>

      {/* Beyond the classroom */}
      <section className="pr2p-section pr2p-section--soft">
        <div className="pr2p-container">
          <div className="pr2p-head">
            <Reveal>
              <span className="pr2p-kicker">{extraKicker}</span>
              <h2 className="pr2p-h2">{extraHeading}</h2>
              <p className="pr2p-lead">{extraText}</p>
            </Reveal>
          </div>
          <BeyondClassroom
            primaryImage1="/images/prime-rose/music-ensemble.jpg"
            primaryImage2="/images/prime-rose/handprint-joy.jpg"
            secondaryImage1={extraImage1}
            secondaryImage2={extraImage2}
          />
        </div>
      </section>

      {/* CTA */}
      <section className="pr2-section pr2-section--soft">
        <div className="pr2-container">
          <div className="pr2-cta">
            <div className="pr2-cta__blob" aria-hidden="true" />
            <div className="pr2-cta__body" style={{ maxWidth: "none", textAlign: "center", margin: "0 auto" }}>
              <span className="pr2p-hero__kicker">{ctaKicker}</span>
              <h2>{ctaHeading}</h2>
              <div style={{ marginTop: 12 }}>
                <Link href="/apply" className="pr2-btn pr2-btn--light">
                  {ctaLabel} <ArrowRight size={17} />
                </Link>
              </div>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
