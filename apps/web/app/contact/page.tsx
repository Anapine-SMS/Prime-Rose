import type { Metadata } from "next";
import PageHero from "@/components/PageHero";
import ContactForm from "@/components/ContactForm";
import { Reveal } from "@/components/motion";
import { Pin, Phone, Mail, Clock } from "@/components/icons";
import { school as fallbackSchool } from "@/lib/content";
import { getSiteData, mergeContent } from "@/lib/site-data";
import { assertSitePage } from "@/lib/site-gate";
import { normalizePages } from "@duga/core";

export const metadata: Metadata = {
  title: "Contact Us",
  description:
    "Contact Prime Rose and Unicorn Cosmopolitan Academy, Akobo, Ibadan. Call, email or visit our campus.",
};

export default async function ContactPage() {
  await assertSitePage("contact");
  const lat = process.env.NEXT_PUBLIC_SCHOOL_LAT ?? "8.9123";
  const lng = process.env.NEXT_PUBLIC_SCHOOL_LNG ?? "8.4066";

  const { school, content: raw } = await getSiteData();
  const content = mergeContent(raw);
  const pages = normalizePages(content.pages);
  const p = pages.contact ?? {};
  const heroTitle = String(p.heroTitle ?? "");
  const heroSubtitle = String(p.heroSubtitle ?? "");
  const formHeading = String(p.formHeading ?? "");
  const detailsHeading = String(p.detailsHeading ?? "");
  const info = {
    address: school?.address ?? fallbackSchool.address,
    phone: school?.phone ?? fallbackSchool.phone,
    email: school?.email ?? fallbackSchool.email,
    hours: content.contact.hours || "Monday – Friday · 7:30am – 4:00pm",
  };

  const DETAILS = [
    { icon: Pin, title: "Visit us", value: info.address },
    { icon: Phone, title: "Call us", value: info.phone },
    { icon: Mail, title: "Email us", value: info.email },
    { icon: Clock, title: "Office hours", value: info.hours },
  ];

  return (
    <>
      <PageHero
        kicker="Contact"
        title={heroTitle}
        subtitle={heroSubtitle}
      />
      <section className="pr2p-section">
        <div className="pr2p-container">
          <div className="pr2p-contact-grid">
            <Reveal variant="left">
              <div className="pr2p-form-card">
                <h3 style={{ fontFamily: "var(--duga-font-display)", fontSize: 21, fontWeight: 600, color: "var(--duga-primary-ink)", marginBottom: 18 }}>{formHeading}</h3>
                <ContactForm />
              </div>
            </Reveal>
            <Reveal variant="right" delay={100}>
              <div>
                {DETAILS.map((d) => {
                  const Icon = d.icon;
                  return (
                    <div key={d.title} className="pr2p-info-card">
                      <span className="pr2p-info-card__icon"><Icon size={19} /></span>
                      <div>
                        <h3>{d.title}</h3>
                        <p>{d.value}</p>
                      </div>
                    </div>
                  );
                })}
                <div className="pr2p-map-wrap">
                  <iframe
                    style={{ width: "100%", height: 260, border: 0, display: "block" }}
                    title="Prime Rose Academy location map"
                    loading="lazy"
                    src={`https://www.openstreetmap.org/export/embed.html?bbox=${Number(lng) - 0.01}%2C${Number(lat) - 0.01}%2C${Number(lng) + 0.01}%2C${Number(lat) + 0.01}&layer=mapnik&marker=${lat}%2C${lng}`}
                  />
                </div>
              </div>
            </Reveal>
          </div>
        </div>
      </section>
    </>
  );
}
