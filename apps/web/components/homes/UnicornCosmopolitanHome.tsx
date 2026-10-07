"use client";

import type { CSSProperties } from "react";
import { Quote } from "@/components/icons";
import TestimonialCarousel from "@/components/TestimonialCarousel";
import PhotoCarousel, { useAutoCycle } from "@/components/PhotoCarousel";
import TestimonialBackdrop, { useTestimonials } from "@/components/TestimonialBackdrop";
import { BlockIcon, BlockLink } from "@/components/blocks";
import { useBrand, usePageBlocks } from "@/lib/brand-context";
import { blockCards, blockText, cardText, paragraphs } from "@duga/core";

export default function UnicornCosmopolitanHome() {
  const { config } = useBrand();
  const page = usePageBlocks("home");
  const testimonials = useTestimonials();
  const shown = (id: string) => (page[id] && !page[id].hidden ? page[id] : null);
  const hero = page.hero;
  const strip = shown("strip");
  const director = shown("director");
  const offer = shown("offer");
  const why = shown("why");
  const quotes = shown("testimonials");
  const advert = shown("advert");
  const cta = shown("cta");
  const t = blockText;

  const heroPhotos = blockCards(hero, "photos").map((c) => cardText(c, "image")).filter(Boolean);
  const [heroSlide, setHeroSlide] = useAutoCycle(heroPhotos.length, 4000);
  const tiles = blockCards(strip, "tiles").filter((c) => cardText(c, "title"));
  const collage = director ? [t(director, "image1"), t(director, "image2"), t(director, "image3")] : [];

  return (
    <>
      {/* ---------- Hero ---------- */}
      <section className="uc2-hero">
        <PhotoCarousel images={heroPhotos} active={heroSlide} className="uc2-hero__img" />
        <div className="uc2-hero__scrim" aria-hidden="true" />
        <div className="uc2-container uc2-hero__inner">
          <div className="uc2-hero__badge">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={config.logo} alt="" />
          </div>
          {t(hero, "eyebrow") && <span className="uc2-hero__eyebrow">{t(hero, "eyebrow")}</span>}
          <h1>{t(hero, "title")}</h1>
          <p>{t(hero, "text")}</p>
          <div className="uc2-hero__cta">
            {t(hero, "button1Label") && (
              <BlockLink link={t(hero, "button1Link")} fallback="/apply" className="uc2-btn uc2-btn--solid">{t(hero, "button1Label")}</BlockLink>
            )}
            {t(hero, "button2Label") && (
              <BlockLink link={t(hero, "button2Link")} fallback="/academics" className="uc2-btn uc2-btn--outline">{t(hero, "button2Label")}</BlockLink>
            )}
          </div>
          {heroPhotos.length > 1 && (
            <div className="uc2-hero__dots">
              {heroPhotos.map((src, i) => (
                <button key={`${src}-${i}`} type="button" className={i === heroSlide ? "active" : ""} onClick={() => setHeroSlide(i)} aria-label={`Show photo ${i + 1}`} />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* ---------- Quick links strip ---------- */}
      {tiles.length > 0 && (
        <div className="uc2-strip" style={{ ["--uc2-strip-cols" as string]: tiles.length } as CSSProperties}>
          {tiles.map((tile) => (
            <BlockLink key={tile.id} link={cardText(tile, "link")} className="uc2-strip__item">
              <span>{cardText(tile, "title")}</span>
            </BlockLink>
          ))}
        </div>
      )}

      {/* ---------- Director's Message ---------- */}
      {director && (
        <section className="uc2-section">
          <div className="uc2-container uc2-director">
            <div className="uc2-director__body">
              <h2 style={{ fontFamily: "var(--duga-font-display)", fontSize: "clamp(24px, 3vw, 34px)", fontWeight: 600, color: "var(--duga-primary-ink)", margin: 0, lineHeight: 1.2 }}>
                {t(director, "heading")}
              </h2>
              {paragraphs(t(director, "text")).map((p, i) => (
                <p key={i}>{p}</p>
              ))}
            </div>
            <div className="uc2-collage">
              {collage[0] && (
                <div className="uc2-collage__main">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={collage[0]} alt={`${config.name} students`} />
                </div>
              )}
              {collage[1] && (
                <div className="uc2-collage__a">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={collage[1]} alt={`${config.name} students`} />
                </div>
              )}
              {collage[2] && (
                <div className="uc2-collage__b">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={collage[2]} alt={`A ${config.name} student`} />
                </div>
              )}
            </div>
          </div>
        </section>
      )}

      {/* ---------- What We Offer ---------- */}
      {offer && (
        <section className="uc2-section uc2-section--soft">
          <div className="uc2-container">
            <div className="uc2-head">
              {t(offer, "kicker") && <span className="uc2-kicker">{t(offer, "kicker")}</span>}
              <h2>{t(offer, "heading")}</h2>
            </div>
            <div className="uc2-offer-grid">
              {blockCards(offer, "items").map((o) => (
                <div key={o.id} className="uc2-offer-item">
                  <div className="uc2-offer-item__icon"><BlockIcon name={cardText(o, "icon")} size={24} /></div>
                  <div>
                    <h3>{cardText(o, "title")}</h3>
                    <p>{cardText(o, "text")}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ---------- Why Choose Us ---------- */}
      {why && (
        <section className="uc2-section uc2-section--dark uc2-why">
          <div className="uc2-container">
            <div className="uc2-head">
              {t(why, "kicker") && <span className="uc2-kicker">{t(why, "kicker")}</span>}
              <h2>{t(why, "heading")}</h2>
            </div>
            <div className="uc2-why-grid">
              {blockCards(why, "items").map((w) => (
                <div key={w.id} className="uc2-why-item">
                  <div className="uc2-why-item__icon"><BlockIcon name={cardText(w, "icon")} size={26} /></div>
                  <h3>{cardText(w, "title")}</h3>
                  <p>{cardText(w, "text")}</p>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {/* ---------- Testimonials ---------- */}
      {quotes && testimonials.length > 0 && (
        <TestimonialBackdrop className="uc2-section" innerClassName="uc2-container">
          <div>
            <div className="uc2-head">
              {t(quotes, "kicker") && <span className="uc2-kicker">{t(quotes, "kicker")}</span>}
              <h2>{t(quotes, "heading")}</h2>
            </div>
            <TestimonialCarousel items={testimonials} />
          </div>
        </TestimonialBackdrop>
      )}

      {/* ---------- Enrolment advert banner ---------- */}
      {advert && (
        <section className="uc2-ad">
          {t(advert, "image") && (
            // eslint-disable-next-line @next/next/no-img-element
            <img className="uc2-ad__img" src={t(advert, "image")} alt="" />
          )}
          <div className="uc2-ad__scrim" aria-hidden="true" />
          <div className="uc2-container uc2-ad__inner">
            {t(advert, "eyebrow") && <span className="uc2-hero__eyebrow">{t(advert, "eyebrow")}</span>}
            <h2>{t(advert, "heading")}</h2>
            <p>{t(advert, "text")}</p>
            {t(advert, "buttonLabel") && (
              <BlockLink link={t(advert, "buttonLink")} fallback="/apply" className="uc2-btn uc2-btn--solid">{t(advert, "buttonLabel")}</BlockLink>
            )}
          </div>
        </section>
      )}

      {/* ---------- Final CTA ---------- */}
      {cta && (
        <section className="uc2-cta">
          <Quote size={32} style={{ color: "var(--duga-gold)", marginBottom: 14 }} />
          <h2>{t(cta, "heading")}</h2>
          <p>{t(cta, "text")}</p>
          <div className="uc2-cta__row">
            {t(cta, "button1Label") && (
              <BlockLink link={t(cta, "button1Link")} fallback="/apply" className="uc2-btn uc2-btn--solid">{t(cta, "button1Label")}</BlockLink>
            )}
            {t(cta, "button2Label") && (
              <BlockLink link={t(cta, "button2Link")} fallback="portal" className="uc2-btn uc2-btn--outline">{t(cta, "button2Label")}</BlockLink>
            )}
          </div>
        </section>
      )}
    </>
  );
}
