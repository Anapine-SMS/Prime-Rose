"use client";

import TestimonialCarousel from "@/components/TestimonialCarousel";
import TestimonialBackdrop, { useTestimonials } from "@/components/TestimonialBackdrop";
import PtaList from "@/components/PtaList";
import { usePageBlocks } from "@/lib/brand-context";
import { blockText as t } from "@duga/core";

export function TestimonialsContent() {
  const items = useTestimonials();
  if (items.length === 0) return null;
  return (
    <TestimonialBackdrop className="pr2p-section" innerClassName="pr2p-container">
      <TestimonialCarousel items={items} />
    </TestimonialBackdrop>
  );
}

export function PtaContent() {
  const page = usePageBlocks("pta");
  const s = page.executives;
  return (
    <section className="pr2p-section">
      <div className="pr2p-container">
        {(t(s, "kicker") || t(s, "heading")) && (
          <div className="pr2p-head" style={{ textAlign: "left", margin: "0 0 36px" }}>
            {t(s, "kicker") && <span className="pr2p-kicker">{t(s, "kicker")}</span>}
            {t(s, "heading") && <h2 className="pr2p-h2">{t(s, "heading")}</h2>}
          </div>
        )}
        <PtaList />
        {t(s, "joinText") && (
          <div className="pr2p-card" style={{ marginTop: 32, background: "var(--duga-surface)" }}>
            <p style={{ margin: 0 }}>{t(s, "joinText")}</p>
          </div>
        )}
      </div>
    </section>
  );
}
