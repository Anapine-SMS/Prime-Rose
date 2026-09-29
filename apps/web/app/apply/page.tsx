import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import ApplicationForm from "@/components/ApplicationForm";
import { Reveal } from "@/components/motion";
import ApplyPhoto from "@/components/ApplyPhoto";
import { admissionRequirements } from "@/lib/content";
import { getPageContent } from "@/lib/site-data";
import { assertSitePage } from "@/lib/site-gate";
import type { PageCard } from "@duga/core";

export const metadata: Metadata = {
  title: "Apply for Admission",
  description:
    "Apply online for admission to Prime Rose and Unicorn Cosmopolitan Academy, Akobo, Ibadan.",
};

function strList(value: string | string[] | PageCard[] | undefined, fallback: string[]): string[] {
  return Array.isArray(value) && value.length > 0 && typeof value[0] === "string" ? (value as string[]) : fallback;
}

export default async function ApplyPage() {
  await assertSitePage("apply");
  const { page } = await getPageContent("apply");
  const heroTitle = String(page.heroTitle ?? "");
  const heroSubtitle = String(page.heroSubtitle ?? "");
  const formHeading = String(page.formHeading ?? "");
  const prepKicker = String(page.prepKicker ?? "");
  const prepHeading = String(page.prepHeading ?? "");
  const requirements = strList(page.requirements, admissionRequirements);
  const note = String(page.note ?? "");
  const image1 = String(page.image1 ?? "") || "/images/prime-rose/pupil-portrait.jpg";
  const image2 = String(page.image2 ?? "") || "/images/unicorn/student-portrait.jpg";

  return (
    <>
      <PageHero
        kicker="Apply"
        title={heroTitle}
        subtitle={heroSubtitle}
      />
      <section className="pr2p-section">
        <div className="pr2p-container">
          <div className="pr2p-grid-2">
            <Reveal variant="right" delay={80}>
              <div>
                <div className="pr2p-form-card">
                  <h3 style={{ fontFamily: "var(--duga-font-display)", fontSize: 21, fontWeight: 600, color: "var(--duga-primary-ink)", marginBottom: 18 }}>{formHeading}</h3>
                  <ApplicationForm />
                </div>
              </div>
            </Reveal>
            <Reveal variant="left">
              <div>
                <span className="pr2p-kicker">{prepKicker}</span>
                <h2 className="pr2p-h2" style={{ marginBottom: 22 }}>
                  {prepHeading}
                </h2>
                <div className="pr2p-form-card">
                  <ul className="pr2p-check-list">
                    {requirements.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                </div>
                {note && (
                  <p style={{ marginTop: 18, color: "var(--duga-ink)", fontSize: 14.5, lineHeight: 1.6 }}>{note}</p>
                )}
                <div style={{ marginTop: 24, maxWidth: 320 }}>
                  <ApplyPhoto primaryImage={image1} secondaryImage={image2} />
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}
