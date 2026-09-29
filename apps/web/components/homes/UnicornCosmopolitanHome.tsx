"use client";

import Link from "next/link";
import { portalUrl } from "@/lib/content";
import type { SiteContentData } from "@/lib/site-data";
import { Cap, Home, Trophy, Users, Shield, Quote, Target } from "@/components/icons";
import TestimonialCarousel from "@/components/TestimonialCarousel";
import PhotoCarousel, { useAutoCycle } from "@/components/PhotoCarousel";
import TestimonialBackdrop from "@/components/TestimonialBackdrop";
import { useBrand, useBrandTestimonials } from "@/lib/brand-context";

const OFFER_ITEMS = [
  { title: "Junior Secondary (JSS 1–3)", text: "The 9-year basic education curriculum, built for BECE success.", Icon: Cap },
  { title: "Senior Secondary (SSS 1–3)", text: "Science, Arts and Commercial streams preparing for WAEC, NECO and JAMB.", Icon: Cap },
  { title: "Boarding & Pastoral Care", text: "Safe, supervised hostels with night study and 24/7 staff supervision.", Icon: Home },
  { title: "Sports & Athletics", text: "Inter-house sports, football and daily physical education.", Icon: Trophy },
  { title: "Clubs & Societies", text: "Debate, press, JETS and literary clubs for every interest.", Icon: Users },
];

const HERO_PHOTOS = [
  "/images/unicorn/assembly.jpg",
  "/images/unicorn/students-laughing.jpg",
  "/images/unicorn/computer-lab.jpg",
  "/images/unicorn/flying-colours.jpg",
];

const WHY_ITEMS = [
  { title: "Experienced Teachers", text: "Qualified, dedicated teachers who know every student by name.", Icon: Users },
  { title: "Proven Results", text: "Consistent, strong performance across national and interstate exams and competitions every year.", Icon: Shield },
  { title: "Dedicated Pastoral Care", text: "Boarding houses and mentorship that shape character, not just grades.", Icon: Target },
];

export default function UnicornCosmopolitanHome({ content }: { content: SiteContentData }) {
  const { config } = useBrand();
  const testimonials = useBrandTestimonials(content.testimonials);
  const [heroSlide, setHeroSlide] = useAutoCycle(HERO_PHOTOS.length, 4000);
  return (
    <>
      {/* ---------- Hero ---------- */}
      <section className="uc2-hero">
        <PhotoCarousel images={HERO_PHOTOS} active={heroSlide} className="uc2-hero__img" />
        <div className="uc2-hero__scrim" aria-hidden="true" />
        <div className="uc2-container uc2-hero__inner">
          <div className="uc2-hero__badge">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={config.logo} alt="" />
          </div>
          <span className="uc2-hero__eyebrow">Secondary Education · Akobo, Ibadan</span>
          <h1>{config.heroLines.join(" ")}</h1>
          <p>{config.heroLead}</p>
          <div className="uc2-hero__cta">
            <Link href="/apply" className="uc2-btn uc2-btn--solid">Apply Now</Link>
            <Link href="/academics" className="uc2-btn uc2-btn--outline">Explore Academics</Link>
          </div>
          <div className="uc2-hero__dots">
            {HERO_PHOTOS.map((src, i) => (
              <button key={src} type="button" className={i === heroSlide ? "active" : ""} onClick={() => setHeroSlide(i)} aria-label={`Show photo ${i + 1}`} />
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Tri-panel strip ---------- */}
      <div className="uc2-strip">
        <Link href="/gallery" className="uc2-strip__item"><span>Student Life</span></Link>
        <Link href={portalUrl} target="_blank" rel="noopener noreferrer" className="uc2-strip__item"><span>School Portal</span></Link>
        <Link href="/academics" className="uc2-strip__item"><span>Boarding &amp; Day</span></Link>
      </div>

      {/* ---------- Director's Message ---------- */}
      <section className="uc2-section">
        <div className="uc2-container uc2-director">
          <div className="uc2-director__body">
            <h2 style={{ fontFamily: "var(--duga-font-display)", fontSize: "clamp(24px, 3vw, 34px)", fontWeight: 600, color: "var(--duga-primary-ink)", margin: 0, lineHeight: 1.2 }}>Excellence is our standard</h2>
            <p>
              At Unicorn Cosmopolitan College, we believe every student who walks through our gates has the
              capacity for greatness. Our role is to draw it out — through rigorous academics, disciplined
              character formation and a community that pushes each student to be their best.
            </p>
            <p>
              From JSS1 to SSS3, our students are prepared not just for WAEC and NECO, but for the world beyond
              — confident, capable and ready to lead.
            </p>
          </div>
          <div className="uc2-collage">
            <div className="uc2-collage__main">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/unicorn/classroom-tall.jpg" alt="Unicorn Cosmopolitan College students studying in class" />
            </div>
            <div className="uc2-collage__a">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/unicorn/students-chatting.jpg" alt="Unicorn Cosmopolitan College students" />
            </div>
            <div className="uc2-collage__b">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/images/unicorn/student-portrait.jpg" alt="A Unicorn Cosmopolitan College student" />
            </div>
          </div>
        </div>
      </section>

      {/* ---------- What We Offer ---------- */}
      <section className="uc2-section uc2-section--soft">
        <div className="uc2-container">
          <div className="uc2-head">
            <span className="uc2-kicker">Our Programmes</span>
            <h2>What We Offer</h2>
          </div>
          <div className="uc2-offer-grid">
            {OFFER_ITEMS.map((o) => (
              <div key={o.title} className="uc2-offer-item">
                <div className="uc2-offer-item__icon"><o.Icon size={24} /></div>
                <div>
                  <h3>{o.title}</h3>
                  <p>{o.text}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Why Choose Us ---------- */}
      <section className="uc2-section uc2-section--dark uc2-why">
        <div className="uc2-container">
          <div className="uc2-head">
            <span className="uc2-kicker">Why Choose Us</span>
            <h2>A choice that makes the difference</h2>
          </div>
          <div className="uc2-why-grid">
            {WHY_ITEMS.map((w) => (
              <div key={w.title} className="uc2-why-item">
                <div className="uc2-why-item__icon"><w.Icon size={26} /></div>
                <h3>{w.title}</h3>
                <p>{w.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ---------- Testimonials ---------- */}
      {testimonials.length > 0 && (
        <TestimonialBackdrop className="uc2-section" innerClassName="uc2-container">
          <div>
            <div className="uc2-head">
              <span className="uc2-kicker">Testimonials</span>
              <h2>What parents say</h2>
            </div>
            <TestimonialCarousel items={testimonials} />
          </div>
        </TestimonialBackdrop>
      )}

      {/* ---------- Enrolment advert banner ---------- */}
      <section className="uc2-ad">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img className="uc2-ad__img" src="/images/unicorn/students-laughing.jpg" alt="" />
        <div className="uc2-ad__scrim" aria-hidden="true" />
        <div className="uc2-container uc2-ad__inner">
          <span className="uc2-hero__eyebrow">Admissions Open · 2026/2027</span>
          <h2>Secure your child&rsquo;s place this session</h2>
          <p>Limited spaces remain across JSS and SSS — apply online in minutes.</p>
          <Link href="/apply" className="uc2-btn uc2-btn--solid">Apply Now</Link>
        </div>
      </section>

      {/* ---------- Final CTA ---------- */}
      <section className="uc2-cta">
        <Quote size={32} style={{ color: "var(--duga-gold)", marginBottom: 14 }} />
        <h2>Your child&rsquo;s future starts here</h2>
        <p>Join a community built on godliness and strength — apply for the 2026/2027 academic session.</p>
        <div className="uc2-cta__row">
          <Link href="/apply" className="uc2-btn uc2-btn--solid">Apply Now</Link>
          <Link href={portalUrl} target="_blank" rel="noopener noreferrer" className="uc2-btn uc2-btn--outline">Open the Portal</Link>
        </div>
      </section>
    </>
  );
}
