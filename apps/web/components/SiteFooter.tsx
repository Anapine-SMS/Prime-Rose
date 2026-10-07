"use client";

import Link from "next/link";
import { school as fallbackSchool, portalUrl } from "@/lib/content";
import { useSiteContent } from "@/lib/use-site";
import { Pin, Phone, Mail, Clock, ArrowRight } from "@/components/icons";
import { useBrand, usePageBlocks } from "@/lib/brand-context";
import { blockText } from "@duga/core";

export default function SiteFooter() {
  const { school, website } = useSiteContent();
  const { brand, config } = useBrand();
  const site = usePageBlocks("site");
  const cta = site.footerCta && !site.footerCta.hidden ? site.footerCta : null;

  const enabled = new Set(website.pages.length ? website.pages : ["about", "academics", "admissions", "gallery", "testimonials", "news", "contact", "apply"]);
  const show = (slug: string) => enabled.has(slug);

  const info = {
    name: config.name,
    motto: config.tagline,
    address: school?.address ?? fallbackSchool.address,
    phone: school?.phone ?? fallbackSchool.phone,
    phone2: fallbackSchool.phone2,
    email: school?.email ?? fallbackSchool.email,
    hours: blockText(site.footer, "hours"),
    about: config.about,
    tagline: config.tagline,
  };

  return (
    <footer className={`mkt-footer${brand === "SECONDARY" ? " mkt-footer--straight" : ""}`}>
      {cta && (
      <div className="mkt-footer-cta">
        <div className="mkt-container mkt-footer-cta-inner">
          <div>
            {blockText(cta, "kicker") && <span className="mkt-kicker mkt-kicker--light">{blockText(cta, "kicker")}</span>}
            <h3>{blockText(cta, "heading")}</h3>
            <p>{info.phone} · {info.email}</p>
          </div>
          <div className="mkt-footer-cta-actions">
            <Link href={show("apply") ? "/apply" : "/contact"} className="duga-btn mkt-btn--light duga-btn--arrow">
              {blockText(cta, "button1Label") || "Start Application"} <ArrowRight size={15} className="mkt-arrow" />
            </Link>
            <Link href="/contact" className="duga-btn mkt-btn--glass duga-btn--arrow">
              {blockText(cta, "button2Label") || "Contact Us"} <ArrowRight size={15} className="mkt-arrow" />
            </Link>
          </div>
        </div>
      </div>
      )}

      <div className="mkt-container">
        <div className="mkt-footer-grid">
          <div className="mkt-footer-brand">
            <Link href="/" aria-label={`${config.name} home`} className="mkt-logo">
              <span className="mkt-logo-badge">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={config.logo} alt="" />
              </span>
              <span>
                <span className="mkt-logo-name">{config.shortName}</span>
                <span className="mkt-logo-sub">{config.tagline}</span>
              </span>
            </Link>
            <p>{info.about}</p>
          </div>

          <div className="mkt-footer-col">
            <h4>Explore</h4>
            {show("about") && <Link href="/about">About Us</Link>}
            {show("academics") && <Link href="/academics">Academics</Link>}
            {show("admissions") && <Link href="/admissions">Admissions</Link>}
            {show("gallery") && <Link href="/gallery">Gallery</Link>}
            {show("testimonials") && <Link href="/testimonials">Testimonials</Link>}
            {show("news") && <Link href="/news">News &amp; Events</Link>}
          </div>

          <div className="mkt-footer-col">
            <h4>Portals</h4>
            {show("apply") && <Link href="/apply">Apply Online</Link>}
            <Link href={portalUrl} target="_blank" rel="noopener noreferrer">Parent Portal</Link>
            <Link href={portalUrl} target="_blank" rel="noopener noreferrer">Student Portal</Link>
            <Link href={portalUrl} target="_blank" rel="noopener noreferrer">Staff Portal</Link>
            {show("contact") && <Link href="/contact">Contact Us</Link>}
          </div>

          <div className="mkt-footer-col">
            <h4>Contact</h4>
            <p style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
              <Pin size={15} style={{ marginTop: 2, flexShrink: 0 }} /> {info.address}
            </p>
            <p style={{ display: "flex", gap: 9, alignItems: "center", marginTop: 8 }}>
              <Phone size={15} /> {info.phone}{info.phone2 && !info.phone.includes(info.phone2) ? ` / ${info.phone2}` : ""}
            </p>
            <p style={{ display: "flex", gap: 9, alignItems: "center", marginTop: 8 }}>
              <Mail size={15} /> {info.email}
            </p>
            <p style={{ display: "flex", gap: 9, alignItems: "center", marginTop: 8 }}>
              <Clock size={15} /> {info.hours}
            </p>
          </div>
        </div>

        <div className="mkt-footer-bottom">
          <span>
            © {new Date().getFullYear()} {info.name}. All rights reserved.
          </span>
          <span>{info.tagline}</span>
        </div>
      </div>
    </footer>
  );
}
