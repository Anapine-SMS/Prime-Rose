"use client";

import Link from "next/link";
import { school as fallbackSchool } from "@/lib/content";
import { useSiteContent } from "@/lib/use-site";
import { Pin, Phone, Mail, Clock, ArrowRight } from "@/components/icons";
import { isExternalLink, resolveLink, useBrand, usePageBlocks } from "@/lib/brand-context";
import { blockCards, blockText, cardText } from "@duga/core";

export default function SiteFooter() {
  const { school, website } = useSiteContent();
  const { brand, config } = useBrand();
  const site = usePageBlocks("site");
  const cta = site.footerCta && !site.footerCta.hidden ? site.footerCta : null;
  const footer = site.footer;
  const exploreLinks = blockCards(footer, "exploreLinks");
  const portalLinks = blockCards(footer, "portalLinks");

  const enabled = new Set(website.pages.length ? website.pages : ["about", "academics", "admissions", "gallery", "testimonials", "news", "contact", "apply"]);
  const managedPages = new Set(["about", "academics", "admissions", "gallery", "testimonials", "news", "contact", "apply"]);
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
            <Link href={resolveLink(blockText(cta, "button1Link"), show("apply") ? "/apply" : "/contact")} className="duga-btn mkt-btn--light duga-btn--arrow">
              {blockText(cta, "button1Label") || "Start Application"} <ArrowRight size={15} className="mkt-arrow" />
            </Link>
            <Link href={resolveLink(blockText(cta, "button2Link"), "/contact")} className="duga-btn mkt-btn--glass duga-btn--arrow">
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
            <h4>{blockText(footer, "exploreHeading") || "Explore"}</h4>
            {exploreLinks.map((item) => {
              const href = resolveLink(cardText(item, "link"));
              const slug = href.startsWith("/") ? (href.slice(1).split("/")[0] ?? "") : "";
              if (managedPages.has(slug) && !show(slug)) return null;
              return <Link key={item.id} href={href} target={isExternalLink(href) ? "_blank" : undefined} rel={isExternalLink(href) ? "noopener noreferrer" : undefined}>{cardText(item, "title")}</Link>;
            })}
          </div>

          <div className="mkt-footer-col">
            <h4>{blockText(footer, "portalsHeading") || "Portals"}</h4>
            {portalLinks.map((item) => {
              const href = resolveLink(cardText(item, "link"));
              const slug = href.startsWith("/") ? (href.slice(1).split("/")[0] ?? "") : "";
              if (managedPages.has(slug) && !show(slug)) return null;
              return <Link key={item.id} href={href} target={isExternalLink(href) ? "_blank" : undefined} rel={isExternalLink(href) ? "noopener noreferrer" : undefined}>{cardText(item, "title")}</Link>;
            })}
          </div>

          <div className="mkt-footer-col">
            <h4>{blockText(footer, "contactHeading") || "Contact"}</h4>
            <p style={{ display: "flex", gap: 9, alignItems: "flex-start" }}>
              <Pin size={15} style={{ marginTop: 2, flexShrink: 0 }} /> <span>{blockText(footer, "addressLabel") || "Address"}: {info.address}</span>
            </p>
            <p style={{ display: "flex", gap: 9, alignItems: "center", marginTop: 8 }}>
              <Phone size={15} /> <span>{blockText(footer, "phoneLabel") || "Phone"}: {info.phone}{info.phone2 && !info.phone.includes(info.phone2) ? ` / ${info.phone2}` : ""}</span>
            </p>
            <p style={{ display: "flex", gap: 9, alignItems: "center", marginTop: 8 }}>
              <Mail size={15} /> <span>{blockText(footer, "emailLabel") || "Email"}: {info.email}</span>
            </p>
            <p style={{ display: "flex", gap: 9, alignItems: "center", marginTop: 8 }}>
              <Clock size={15} /> <span>{blockText(footer, "hoursLabel") || "Office hours"}: {info.hours}</span>
            </p>
          </div>
        </div>

        <div className="mkt-footer-bottom">
          <span>
            © {new Date().getFullYear()} {info.name}. {blockText(footer, "copyrightSuffix") || "All rights reserved."}
          </span>
          <span>{info.tagline}</span>
        </div>
      </div>
    </footer>
  );
}
