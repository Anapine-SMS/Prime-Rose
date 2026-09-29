"use client";

import Link from "next/link";
import { portalUrl } from "@/lib/content";
import type { SiteContentData } from "@/lib/site-data";
import ScallopDefs from "@/components/ScallopDefs";
import TestimonialCarousel from "@/components/TestimonialCarousel";
import PhotoCarousel, { useAutoCycle } from "@/components/PhotoCarousel";
import TestimonialBackdrop from "@/components/TestimonialBackdrop";
import { useBrand, useBrandTestimonials } from "@/lib/brand-context";

const TAGS = [
  { label: "Interactive Lessons", tone: "green" },
  { label: "Progress Tracking For Parents", tone: "outline" },
  { label: "Safe Environment", tone: "blue" },
  { label: "Fun Learning Games", tone: "gold" },
];

const OFFER_PHOTOS = [
  "/images/prime-rose/art-class-teacher.jpg",
  "/images/prime-rose/colouring-fun.jpg",
  "/images/prime-rose/teacher-guiding.jpg",
  "/images/prime-rose/music-ensemble.jpg",
];

export default function PrimeRoseHome({ content }: { content: SiteContentData }) {
  const { config } = useBrand();
  const testimonials = useBrandTestimonials(content.testimonials);
  const [offerSlide, setOfferSlide] = useAutoCycle(OFFER_PHOTOS.length, 3500);
  return (
    <>
      <ScallopDefs />
      {/* ---------- Hero ---------- */}
      <section className="pr2-hero">
        <div className="pr2-hero__pattern" aria-hidden="true" />
        <div className="pr2-container pr2-hero__inner">
          <div className="pr2-hero__copy">
            <h1>Welcome to Prime Rose Academy</h1>
            <p>{config.heroLead}</p>
            <div className="pr2-hero__cta">
              <Link href="/apply" className="pr2-btn pr2-btn--solid">Get Started Now</Link>
              <Link href="/gallery" className="pr2-btn pr2-btn--light">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/images/prime-rose/avatar-pupil.jpg" alt="" className="pr2-btn__avatar" />
                Enjoy Class
              </Link>
            </div>
          </div>
          <div className="pr2-hero__art">
            <svg className="pr2-hero__arc" viewBox="0 0 160 200" aria-hidden="true"><path d="M140 10C70 10 20 70 20 140" fill="none" stroke="#fff" strokeWidth="6" strokeLinecap="round" /></svg>
            <span className="pr2-hero__star" aria-hidden="true">
              <svg viewBox="0 0 40 40"><path d="M20 2c2 8 8 14 16 16-8 2-14 8-16 16-2-8-8-14-16-16 8-2 14-8 16-16Z" fill="none" stroke="#fff" strokeWidth="2" /></svg>
            </span>
            <div className="pr2-hero__lobe" aria-hidden="true" />
            <div className="pr2-hero__blob">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/prime-rose/hands-up-paint.jpg" alt="Prime Rose Academy pupils with painted hands raised" />
            </div>
            <span className="pr2-hero__burst" aria-hidden="true">✺</span>
          </div>
        </div>
      </section>

      {/* ---------- What We Offer ---------- */}
      <section className="pr2-section">
        <div className="pr2-container pr2-offer">
          <div className="pr2-offer__photo">
            <PhotoCarousel images={OFFER_PHOTOS} active={offerSlide} alt="Life in a Prime Rose Academy classroom" />
            <div className="pr2-dots">
              {OFFER_PHOTOS.map((src, i) => (
                <button key={src} type="button" className={i === offerSlide ? "active" : ""} onClick={() => setOfferSlide(i)} aria-label={`Show photo ${i + 1}`} />
              ))}
            </div>
          </div>
          <div className="pr2-offer__body">
            <h2>What We Offer For Students</h2>
            <p>Our expert-designed activities help children grow their minds, build confidence, and fall in love with learning.</p>
            <div className="pr2-tag-cluster">
              {TAGS.map((t) => (
                <span key={t.label} className={`pr2-tag pr2-tag--${t.tone}`}>{t.label}</span>
              ))}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/prime-rose/avatar-colouring.jpg" alt="" className="pr2-tag-bubble pr2-tag-bubble--a" />
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/prime-rose/avatar-handprint.jpg" alt="" className="pr2-tag-bubble pr2-tag-bubble--b" />
            </div>
          </div>
        </div>
      </section>

      {/* ---------- Discover ---------- */}
      <section className="pr2-section pr2-section--soft">
        <div className="pr2-container pr2-discover">
          <div>
            <h2>Discover a World of Wonder &amp; Learning</h2>
            <p>Our lessons are crafted by teachers as well as child development experts to nurture real-world skills as long as boost your child&rsquo;s brainpower ability learn.</p>
            <div className="pr2-discover__row">
              <Link href="/about" className="pr2-btn pr2-btn--solid">About Us</Link>
              <div className="pr2-discover__stat">
                <strong>{config.founded} &ndash; Today</strong>
                <span>Prime Rose Academy Established</span>
              </div>
            </div>
            <div className="pr2-discover__avatars">
              <span className="pr2-avatar pr2-avatar--sm">A</span>
              <span className="pr2-avatar pr2-avatar--sm">B</span>
              <span className="pr2-avatar pr2-avatar--sm">C</span>
              <span>Students success by joining Prime Rose</span>
            </div>
          </div>
          <div className="pr2-scallop">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/prime-rose/music-lesson.jpg" alt="Prime Rose Academy pupils in a music lesson" />
          </div>
        </div>
      </section>

      {/* ---------- Testimonials ---------- */}
      {testimonials.length > 0 && (
        <TestimonialBackdrop className="pr2-section" innerClassName="pr2-container">
          <div style={{ textAlign: "center" }}>
            <h2>Parents Love to Share Their Story</h2>
            <p className="pr2-lead-center">We believe every child deserves access to joyful, meaningful learning experiences.</p>
            <TestimonialCarousel items={testimonials} />
          </div>
        </TestimonialBackdrop>
      )}

      {/* ---------- CTA banner ---------- */}
      <section className="pr2-section pr2-section--soft">
        <div className="pr2-container">
          <div className="pr2-cta">
            <div className="pr2-cta__blob" aria-hidden="true" />
            <div className="pr2-cta__body">
              <h2>Your Child&rsquo;s Learning Journey Starts Today!</h2>
              <p>Join our admissions this term and watch your child fall in love with learning.</p>
              <div className="pr2-cta__row">
                <Link href="/apply" className="pr2-btn pr2-btn--solid">Apply for Admission</Link>
                <div className="pr2-discover__avatars">
                  <span className="pr2-avatar pr2-avatar--sm">P</span>
                  <span className="pr2-avatar pr2-avatar--sm">R</span>
                  <span className="pr2-avatar pr2-avatar--sm">A</span>
                  <span>Already {content.stats[1]?.value ?? "1,200"}+ students learning</span>
                </div>
              </div>
            </div>
            <svg className="pr2-cta__zigzag" viewBox="0 0 120 20" aria-hidden="true"><path d="M0 10 L15 2 L30 18 L45 2 L60 18 L75 2 L90 18 L105 2 L120 10" fill="none" stroke="rgba(255,255,255,0.5)" strokeWidth="3" /></svg>
          </div>
        </div>
      </section>
    </>
  );
}
