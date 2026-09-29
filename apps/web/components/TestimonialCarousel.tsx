"use client";

import { useEffect, useState } from "react";
import { ArrowLeft, ArrowRight } from "@/components/icons";

export interface TestimonialItem {
  quote: string;
  name: string;
  role: string;
}

// A stack of overlapping cards — each card keeps its own tint (alternating
// the brand's two accent tones) as it cycles through front/peek/hidden
// slots, so advancing genuinely looks like "the one behind comes forward
// and a different colour is now on top", not just a content swap.
export default function TestimonialCarousel({ items }: { items: TestimonialItem[] }) {
  const [active, setActive] = useState(0);
  const [paused, setPaused] = useState(false);
  const n = items.length;

  // Cycle on its own; hovering or focusing a card holds it still for reading.
  useEffect(() => {
    if (n < 2 || paused) return;
    const id = setInterval(() => {
      if (!document.hidden) setActive((v) => (v + 1) % n);
    }, 5000);
    return () => clearInterval(id);
  }, [n, paused]);

  if (n === 0) return null;

  function slotFor(i: number): "front" | "left" | "right" | "hidden" {
    const offset = (i - active + n) % n;
    if (offset === 0) return "front";
    if (offset === 1) return "right";
    if (offset === n - 1) return "left";
    return "hidden";
  }

  return (
    <div
      className="tcarousel"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="tcarousel__stage">
        {items.map((t, i) => {
          const slot = slotFor(i);
          const tone = i % 2 === 0 ? "a" : "b";
          return (
            <div
              key={`${t.name}-${i}`}
              className={`tcarousel__card tcarousel__card--${slot} tcarousel__card--${tone}`}
              aria-hidden={slot !== "front"}
            >
              <p>&ldquo;{t.quote}&rdquo;</p>
              <div className="tcarousel__author">
                <span className="tcarousel__avatar">
                  {t.name.split(" ").map((w) => w[0]).filter(Boolean).slice(0, 2).join("")}
                </span>
                <div>
                  <strong>{t.name}</strong>
                  <span>{t.role}</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>
      {n > 1 && (
        <div className="tcarousel__nav">
          <button onClick={() => setActive((v) => (v - 1 + n) % n)} aria-label="Previous testimonial">
            <ArrowLeft size={18} />
          </button>
          <button className="active" onClick={() => setActive((v) => (v + 1) % n)} aria-label="Next testimonial">
            <ArrowRight size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
