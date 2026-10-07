"use client";

import ScallopDefs from "@/components/ScallopDefs";
import TestimonialCarousel from "@/components/TestimonialCarousel";
import PhotoCarousel, { useAutoCycle } from "@/components/PhotoCarousel";
import TestimonialBackdrop, { useTestimonials } from "@/components/TestimonialBackdrop";
import { BlockLink } from "@/components/blocks";
import { usePageBlocks } from "@/lib/brand-context";
import { blockCards, blockText, cardText } from "@duga/core";

export default function PrimeRoseHome() {
  const page = usePageBlocks("home");
  const testimonials = useTestimonials();
  const shown = (id: string) => (page[id] && !page[id].hidden ? page[id] : null);
  const hero = page.hero;
  const offer = shown("offer");
  const discover = shown("discover");
  const quotes = shown("testimonials");
  const cta = shown("cta");
  const t = blockText;

  const offerPhotos = blockCards(offer, "photos").map((c) => cardText(c, "image")).filter(Boolean);
  const [offerSlide, setOfferSlide] = useAutoCycle(offerPhotos.length, 3500);

  return (
    <>
      <ScallopDefs />
      {/* ---------- Hero ---------- */}
      <section className="pr2-hero">
        <div className="pr2-hero__pattern" aria-hidden="true" />
        <div className="pr2-container pr2-hero__inner">
          <div className="pr2-hero__copy">
            <h1>{t(hero, "title")}</h1>
            <p>{t(hero, "text")}</p>
            <div className="pr2-hero__cta">
              {t(hero, "button1Label") && (
                <BlockLink link={t(hero, "button1Link")} fallback="/apply" className="pr2-btn pr2-btn--solid">{t(hero, "button1Label")}</BlockLink>
              )}
              {t(hero, "button2Label") && (
                <BlockLink link={t(hero, "button2Link")} fallback="/gallery" className="pr2-btn pr2-btn--light">
                  {t(hero, "button2Image") && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={t(hero, "button2Image")} alt="" className="pr2-btn__avatar" />
                  )}
                  {t(hero, "button2Label")}
                </BlockLink>
              )}
            </div>
          </div>
          <div className="pr2-hero__art">
            <svg className="pr2-hero__arc" viewBox="0 0 160 200" aria-hidden="true"><path d="M140 10C70 10 20 70 20 140" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" /></svg>
            <span className="pr2-hero__star" aria-hidden="true">
              <svg viewBox="0 0 40 40"><path d="M20 2c2 8 8 14 16 16-8 2-14 8-16 16-2-8-8-14-16-16 8-2 14-8 16-16Z" fill="none" stroke="#fff" strokeWidth="2" /></svg>
            </span>
            <div className="pr2-hero__lobe" aria-hidden="true" />
            <div className="pr2-hero__blob">
              {t(hero, "image") && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={t(hero, "image")} alt={t(hero, "imageAlt")} />
              )}
            </div>
            <span className="pr2-hero__burst" aria-hidden="true">✺</span>
          </div>
        </div>
      </section>

      {/* ---------- What We Offer ---------- */}
      {offer && (
        <section className="pr2-section">
          <div className="pr2-container pr2-offer">
            <div className="pr2-offer__photo">
              <PhotoCarousel images={offerPhotos} active={offerSlide} alt={t(offer, "heading")} />
              {offerPhotos.length > 1 && (
                <div className="pr2-dots">
                  {offerPhotos.map((src, i) => (
                    <button key={`${src}-${i}`} type="button" className={i === offerSlide ? "active" : ""} onClick={() => setOfferSlide(i)} aria-label={`Show photo ${i + 1}`} />
                  ))}
                </div>
              )}
            </div>
            <div className="pr2-offer__body">
              <h2>{t(offer, "heading")}</h2>
              <p>{t(offer, "text")}</p>
              <div className="pr2-tag-cluster">
                {blockCards(offer, "tags").map((tag) => (
                  <span key={tag.id} className={`pr2-tag pr2-tag--${cardText(tag, "tone") || "green"}`}>{cardText(tag, "title")}</span>
                ))}
                {t(offer, "bubble1") && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t(offer, "bubble1")} alt="" className="pr2-tag-bubble pr2-tag-bubble--a" />
                )}
                {t(offer, "bubble2") && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={t(offer, "bubble2")} alt="" className="pr2-tag-bubble pr2-tag-bubble--b" />
                )}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* ---------- Discover ---------- */}
      {discover && (
        <section className="pr2-section pr2-section--soft">
          <div className="pr2-container pr2-discover">
            <div>
              <h2>{t(discover, "heading")}</h2>
              <p>{t(discover, "text")}</p>
              <div className="pr2-discover__row">
                {t(discover, "buttonLabel") && (
                  <BlockLink link={t(discover, "buttonLink")} fallback="/about" className="pr2-btn pr2-btn--solid">{t(discover, "buttonLabel")}</BlockLink>
                )}
                {(t(discover, "statValue") || t(discover, "statLabel")) && (
                  <div className="pr2-discover__stat">
                    <strong>{t(discover, "statValue")}</strong>
                    <span>{t(discover, "statLabel")}</span>
                  </div>
                )}
              </div>
              {t(discover, "avatarsText") && (
                <div className="pr2-discover__avatars">
                  <span className="pr2-avatar pr2-avatar--sm">A</span>
                  <span className="pr2-avatar pr2-avatar--sm">B</span>
                  <span className="pr2-avatar pr2-avatar--sm">C</span>
                  <span>{t(discover, "avatarsText")}</span>
                </div>
              )}
            </div>
            {t(discover, "image") && (
              <div className="pr2-scallop">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={t(discover, "image")} alt={t(discover, "heading")} />
              </div>
            )}
          </div>
        </section>
      )}

      {/* ---------- Testimonials ---------- */}
      {quotes && testimonials.length > 0 && (
        <TestimonialBackdrop className="pr2-section" innerClassName="pr2-container">
          <div style={{ textAlign: "center" }}>
            <h2>{t(quotes, "heading")}</h2>
            {t(quotes, "text") && <p className="pr2-lead-center">{t(quotes, "text")}</p>}
            <TestimonialCarousel items={testimonials} />
          </div>
        </TestimonialBackdrop>
      )}

      {/* ---------- CTA banner ---------- */}
      {cta && (
        <section className="pr2-section pr2-section--soft">
          <div className="pr2-container">
            <div className="pr2-cta">
              <div className="pr2-cta__blob" aria-hidden="true" />
              <div className="pr2-cta__body">
                <h2>{t(cta, "heading")}</h2>
                <p>{t(cta, "text")}</p>
                <div className="pr2-cta__row">
                  {t(cta, "buttonLabel") && (
                    <BlockLink link={t(cta, "buttonLink")} fallback="/apply" className="pr2-btn pr2-btn--solid">{t(cta, "buttonLabel")}</BlockLink>
                  )}
                  {t(cta, "avatarsText") && (
                    <div className="pr2-discover__avatars">
                      <span className="pr2-avatar pr2-avatar--sm">P</span>
                      <span className="pr2-avatar pr2-avatar--sm">R</span>
                      <span className="pr2-avatar pr2-avatar--sm">A</span>
                      <span>{t(cta, "avatarsText")}</span>
                    </div>
                  )}
                </div>
              </div>
              <svg className="pr2-cta__zigzag" viewBox="0 0 120 20" aria-hidden="true"><path d="M0 10 L15 2 L30 18 L45 2 L60 18 L75 2 L90 18 L105 2 L120 10" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="3" /></svg>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
