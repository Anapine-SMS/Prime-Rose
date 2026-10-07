"use client";

import ContactForm from "@/components/ContactForm";
import { Reveal } from "@/components/motion";
import { Pin, Phone, Mail, Clock } from "@/components/icons";
import { useBrand, usePageBlocks } from "@/lib/brand-context";
import { blockText as t } from "@duga/core";

export default function ContactContent({ address, phone, email, mapSrc }: { address: string; phone: string; email: string; mapSrc: string }) {
  const { config } = useBrand();
  const page = usePageBlocks("contact");
  const site = usePageBlocks("site");
  const details = [
    { icon: Pin, title: t(page.details, "visitLabel"), value: address },
    { icon: Phone, title: t(page.details, "callLabel"), value: phone },
    { icon: Mail, title: t(page.details, "emailLabel"), value: email },
    { icon: Clock, title: t(page.details, "hoursLabel"), value: t(site.footer, "hours") },
  ].filter((d) => d.value);

  return (
    <section className="pr2p-section">
      <div className="pr2p-container">
        <div className="pr2p-contact-grid">
          <Reveal variant="left">
            <div className="pr2p-form-card">
              <h3 style={{ fontFamily: "var(--duga-font-display)", fontSize: 21, fontWeight: 600, color: "var(--duga-primary-ink)", marginBottom: 18 }}>
                {t(page.form, "heading")}
              </h3>
              <ContactForm />
            </div>
          </Reveal>
          <Reveal variant="right" delay={100}>
            <div>
              {details.map((d) => {
                const Icon = d.icon;
                return (
                  <div key={d.title + d.value} className="pr2p-info-card">
                    <span className="pr2p-info-card__icon"><Icon size={19} /></span>
                    <div>
                      <h3>{d.title}</h3>
                      <p>{d.value}</p>
                    </div>
                  </div>
                );
              })}
              <div className="pr2p-map-wrap">
                <iframe style={{ width: "100%", height: 260, border: 0, display: "block" }} title={`${config.name} location map`} loading="lazy" src={mapSrc} />
              </div>
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
