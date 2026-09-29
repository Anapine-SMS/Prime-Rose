"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { school as fallbackSchool, portalUrl } from "@/lib/content";
import { useSiteContent } from "@/lib/use-site";
import { Menu, Close, ArrowRight, ChevronDown } from "@/components/icons";
import { useBrand, BRANDS } from "@/lib/brand-context";

// How many links the desktop nav shows before collapsing the rest into the
// "More" dropdown — matches the CSS's own overflow cutoff.
const VISIBLE_NAV_COUNT = 6;

// Graduates and PTA are deliberately not linked here — the portal, not the
// marketing site, is the product's main selling point, and those two pages
// added clutter the school didn't want in the main nav.
const NAV = [
  { href: "/", label: "Home" },
  { href: "/about", label: "About" },
  { href: "/academics", label: "Academics" },
  { href: "/admissions", label: "Admissions" },
  { href: "/testimonials", label: "Testimonials" },
  { href: "/gallery", label: "Gallery" },
  { href: "/news", label: "News" },
  { href: "/contact", label: "Contact" },
];

const FALLBACK_TICKER = [
  "Admissions open for the 2026/2027 session",
  "BECE 2025 — 98% credit pass",
  "New integrated science laboratory commissioned",
  "Boarding & day enrolment available",
  "Inter-house sports festival — Green House champions",
  "National examination preparation at accredited centres",
];

export default function SiteHeader() {
  const [open, setOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const moreRef = useRef<HTMLDivElement>(null);
  const [scrolled, setScrolled] = useState(false);
  const [progress, setProgress] = useState(0);
  const { content, school, website } = useSiteContent();
  const { brand, setBrand, config } = useBrand();

  const schoolInfo = {
    name: school?.name ?? fallbackSchool.name,
    motto: content.contact.motto || fallbackSchool.motto,
    phone: school?.phone ?? fallbackSchool.phone,
    email: school?.email ?? fallbackSchool.email,
  };

  const enabledPages = new Set(website.pages.length ? website.pages : NAV.map((n) => n.href.slice(1)));
  const navLinks = NAV.filter((n) => n.href === "/" || enabledPages.has(n.href.slice(1)));
  const visibleNavLinks = navLinks.slice(0, VISIBLE_NAV_COUNT);
  const moreNavLinks = navLinks.slice(VISIBLE_NAV_COUNT);
  const tickerOn = website.features.length ? website.features.includes("ticker") : true;

  useEffect(() => {
    const onScroll = () => {
      const y = window.scrollY;
      setScrolled(y > 12);
      const max = document.documentElement.scrollHeight - window.innerHeight;
      setProgress(max > 0 ? (y / max) * 100 : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  useEffect(() => {
    if (!moreOpen) return;
    const onClickOutside = (e: MouseEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false);
    };
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [moreOpen]);

  const tickerItems = content?.ticker && content.ticker.length > 0 ? content.ticker : FALLBACK_TICKER;
  const tickerLine = tickerItems.join("   ✦   ");

  return (
    <>
      <div className="mkt-brandbar">
        <div className="mkt-container mkt-brandbar-inner">
          <div className="mkt-brand-switch" role="tablist" aria-label="Choose a school">
            {(Object.keys(BRANDS) as Array<keyof typeof BRANDS>).map((key) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={brand === key}
                className={`mkt-brand-switch__opt${brand === key ? " active" : ""}`}
                onClick={() => setBrand(key)}
              >
                {BRANDS[key].shortName}
              </button>
            ))}
          </div>
          <span className="mkt-announce-contact">
            <a href={`mailto:${schoolInfo.email}`}>{schoolInfo.email}</a>
            <span aria-hidden="true">·</span>
            <a href={`tel:${schoolInfo.phone.replace(/\s/g, "")}`}>{schoolInfo.phone}</a>
          </span>
        </div>
      </div>

      {tickerOn && content.tickerEnabled !== false && (
        <div className="mkt-announce">
          <div className="mkt-container mkt-announce-inner">
            <span className="mkt-announce-message">{tickerItems[0] ?? tickerLine}</span>
          </div>
        </div>
      )}

      <header className={`mkt-header${scrolled ? " is-scrolled" : ""}`}>
        <div className="mkt-scroll-progress" style={{ width: `${progress}%` }} />
        <div className="mkt-container">
          <div className="mkt-header-top">
            <button className="mkt-burger" onClick={() => setOpen((v) => !v)} aria-label="Toggle menu" aria-expanded={open}>
              {open ? <Close size={20} /> : <Menu size={20} />}
            </button>

            <Link href="/" className="mkt-logo mkt-logo--brand" aria-label={config.name}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={config.logo} alt="" />
              <span>
                <span className="mkt-logo-name">{config.shortName}</span>
                <span className="mkt-logo-sub">{config.tagline}</span>
              </span>
            </Link>

            <nav className="mkt-nav" aria-label="Primary">
              {visibleNavLinks.map((n) => (
                <Link key={n.href} href={n.href}>
                  {n.label}
                </Link>
              ))}
              {moreNavLinks.length > 0 && (
                <div className="mkt-nav-more" ref={moreRef}>
                  <button
                    type="button"
                    className="mkt-nav-more__trigger"
                    onClick={() => setMoreOpen((v) => !v)}
                    aria-haspopup="true"
                    aria-expanded={moreOpen}
                  >
                    More <ChevronDown size={14} />
                  </button>
                  {moreOpen && (
                    <div className="mkt-nav-more__panel" role="menu">
                      {moreNavLinks.map((n) => (
                        <Link key={n.href} href={n.href} onClick={() => setMoreOpen(false)} role="menuitem">
                          {n.label}
                        </Link>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </nav>

            <div className="mkt-header-actions">
              <Link className="duga-btn duga-btn--outline duga-btn--sm" href={portalUrl} target="_blank" rel="noopener noreferrer">
                Portal
              </Link>
              <Link className="duga-btn duga-btn--primary duga-btn--arrow" href="/apply">
                Apply Now <ArrowRight size={15} className="mkt-arrow" />
              </Link>
            </div>
          </div>
        </div>

        <div className={`mkt-mobile-menu${open ? " open" : ""}`}>
          {/* Portal/Apply used to sit after all ten nav links, so reaching
              them meant scrolling through the whole list first. Leading with
              them means they're visible the instant the menu opens. */}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 4 }}>
            <Link className="duga-btn duga-btn--outline duga-btn--block" href={portalUrl} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}>
              Portal Login
            </Link>
            <Link className="duga-btn duga-btn--primary duga-btn--block" href="/apply" onClick={() => setOpen(false)}>
              Apply Now
            </Link>
          </div>
          {navLinks.map((n) => (
            <Link key={n.href} href={n.href} onClick={() => setOpen(false)}>
              {n.label}
            </Link>
          ))}
        </div>
      </header>
    </>
  );
}
