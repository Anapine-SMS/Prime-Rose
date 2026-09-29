import type { Metadata } from "next";
import Link from "next/link";
import PageHero from "@/components/PageHero";
import { Reveal } from "@/components/motion";
import { admissionRequirements } from "@/lib/content";
import { getPageContent } from "@/lib/site-data";
import { assertSitePage } from "@/lib/site-gate";
import { ArrowRight, Spark } from "@/components/icons";
import RequirementsList from "@/components/RequirementsList";
import AdmissionsFeeImages from "@/components/AdmissionsFeeImages";
import FeePlans from "@/components/FeePlans";
import type { PageCard } from "@duga/core";

export const metadata: Metadata = {
  title: "Admissions",
  description:
    "How to apply to Prime Rose and Unicorn Cosmopolitan Academy — online application, requirements, assessment and resumption.",
};

function strList(value: string | string[] | PageCard[] | undefined, fallback: string[]): string[] {
  return Array.isArray(value) && value.length > 0 && typeof value[0] === "string" ? (value as string[]) : fallback;
}

function cards(value: unknown): PageCard[] {
  return Array.isArray(value) ? (value as PageCard[]) : [];
}

export default async function AdmissionsPage() {
  await assertSitePage("admissions");
  const { page } = await getPageContent("admissions");
  const heroTitle = String(page.heroTitle ?? "");
  const heroSubtitle = String(page.heroSubtitle ?? "");
  const stepsKicker = String(page.stepsKicker ?? "");
  const stepsHeading = String(page.stepsHeading ?? "");
  const reqsKicker = String(page.reqsKicker ?? "");
  const reqsHeading = String(page.reqsHeading ?? "");
  const requirements = strList(page.requirements, admissionRequirements);
  const ctaTitle = String(page.ctaTitle ?? "");
  const ctaText = String(page.ctaText ?? "");
  const ctaLabel = String(page.ctaLabel ?? "");
  const feesKicker = String(page.feesKicker ?? "");
  const feesHeading = String(page.feesHeading ?? "");
  const feesText = String(page.feesText ?? "");
  const plan1Title = String(page.plan1Title ?? "");
  const plan1Text = String(page.plan1Text ?? "");
  const plan2Title = String(page.plan2Title ?? "");
  const plan2Text = String(page.plan2Text ?? "");
  const plan3Title = String(page.plan3Title ?? "");
  const plan3Text = String(page.plan3Text ?? "");
  const steps = cards(page.stepsCards);
  const feesImage1 = String(page.feesImage1 ?? "") || "/images/prime-rose/classroom-clapping.jpg";
  const feesImage2 = String(page.feesImage2 ?? "") || "/images/unicorn/students-chatting.jpg";

  return (
    <>
      <PageHero
        kicker="Admissions"
        title={heroTitle}
        subtitle={heroSubtitle}
      />

      <section className="pr2p-section">
        <div className="pr2p-container">
          <div className="pr2p-grid-2">
            <Reveal variant="left">
              <div>
                <span className="pr2p-kicker">{stepsKicker}</span>
                <h2 className="pr2p-h2" style={{ marginBottom: 34 }}>{stepsHeading}</h2>
                <div className="pr2p-timeline">
                  {steps.map((s, i) => (
                    <div key={s.id} className="pr2p-timeline-item">
                      <h4>
                        {String(i + 1).padStart(2, "0")}. {s.title}
                      </h4>
                      <p>{s.text}</p>
                    </div>
                  ))}
                </div>
              </div>
            </Reveal>
            <Reveal variant="right" delay={100}>
              <div>
                <span className="pr2p-kicker">{reqsKicker}</span>
                <h2 className="pr2p-h2" style={{ marginBottom: 30 }}>
                  {reqsHeading}
                </h2>
                <div className="pr2p-form-card">
                  <RequirementsList requirements={requirements} />
                </div>
                <div className="pr2p-card" style={{ marginTop: 24, background: "var(--duga-primary)", color: "#fff" }}>
                  <h3 style={{ color: "#fff", display: "flex", gap: 10, alignItems: "center" }}>
                    <Spark size={18} /> {ctaTitle}
                  </h3>
                  <p style={{ color: "rgba(255,255,255,0.85)", margin: "8px 0 18px" }}>
                    {ctaText}
                  </p>
                  <Link href="/apply" className="pr2-btn pr2-btn--light" style={{ display: "inline-flex" }}>
                    {ctaLabel} <ArrowRight size={16} />
                  </Link>
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>

      {/* Fees */}
      <section className="pr2p-section pr2p-section--soft">
        <div className="pr2p-container">
          <div className="pr2p-head">
            <Reveal>
              <span className="pr2p-kicker">{feesKicker}</span>
              <h2 className="pr2p-h2">{feesHeading}</h2>
              <p className="pr2p-lead">{feesText}</p>
            </Reveal>
          </div>
          <FeePlans
            plan1Title={plan1Title}
            plan1Text={plan1Text}
            plan2Title={plan2Title}
            plan2Text={plan2Text}
            plan3Title={plan3Title}
            plan3Text={plan3Text}
          />
          <Reveal delay={120}>
            <div style={{ marginTop: 44, maxWidth: 640, marginLeft: "auto", marginRight: "auto" }}>
              <AdmissionsFeeImages primaryImage={feesImage1} secondaryImage={feesImage2} />
            </div>
          </Reveal>
        </div>
      </section>
    </>
  );
}
