"use client";

import { useState } from "react";
import Photo from "@/components/Photo";
import { Reveal } from "@/components/motion";
import { useSiteContent, type SiteGalleryItem } from "@/lib/use-site";
import { useBrand, usePageBlocks } from "@/lib/brand-context";
import { blockText } from "@duga/core";

const CATEGORIES = ["All", "Students", "Campus", "Facilities", "Events", "Hostel"];


export default function GalleryGrid() {
  const { gallery, loading } = useSiteContent();
  const { brand } = useBrand();
  const copy = usePageBlocks("gallery").photos;
  const [cat, setCat] = useState("All");

  const bySection = <T extends { section: string }>(list: T[]) => list.filter((g) => g.section === "BOTH" || g.section === brand);

  // Exactly the photos listed on the portal's Gallery page (or the built-in
  // set, served by the portal, until that page has been opened).
  const items: SiteGalleryItem[] = bySection(cat === "All" ? gallery : gallery.filter((g) => g.category === cat));

  return (
    <>
      <Reveal>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 40 }}>
          {CATEGORIES.map((c) => (
            <button
              key={c}
              onClick={() => setCat(c)}
              style={{
                background: cat === c ? "var(--duga-primary)" : "#fff",
                color: cat === c ? "#fff" : "var(--duga-ink-2)",
                border: "1px solid var(--duga-border)",
                borderRadius: 999,
                padding: "9px 18px",
                fontSize: 13.5,
                fontWeight: 600,
                cursor: "pointer",
                transition: "background 0.2s ease, color 0.2s ease, transform 0.2s ease",
              }}
              onMouseEnter={(e) => {
                if (cat !== c) e.currentTarget.style.transform = "translateY(-2px)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateY(0)";
              }}
            >
              {c}
            </button>
          ))}
        </div>
      </Reveal>

      {loading && gallery.length === 0 ? (
        <p style={{ textAlign: "center", color: "var(--duga-ink-2)", padding: "40px 0" }}>
          Loading photos…
        </p>
      ) : items.length === 0 ? (
        <Reveal>
          <div style={{ textAlign: "center", padding: "60px 20px", border: "1px dashed var(--duga-border-strong)", borderRadius: 22, background: "var(--duga-surface)" }}>
            <h3 style={{ fontFamily: "var(--duga-font-display)", fontSize: 24, fontWeight: 640, color: "var(--duga-primary-ink)", marginBottom: 10 }}>
              {blockText(copy, "emptyHeading")}
            </h3>
            <p style={{ color: "var(--duga-ink-2)", maxWidth: 420, margin: "0 auto", lineHeight: 1.7 }}>
              {blockText(copy, "emptyText")}
            </p>
          </div>
        </Reveal>
      ) : (
        <div className="mkt-grid mkt-gallery-grid">
          {items.map((g, i) => (
            <Reveal key={g.id} delay={(i % 3) * 80} style={{ gridRow: i % 3 === 1 ? "span 2" : undefined }} variant="zoom">
              <Photo src={g.url} alt={g.alt ?? g.title} ratio="wide" caption={g.title} className="mkt-photo--hover-caption" />
            </Reveal>
          ))}
        </div>
      )}

      {blockText(copy, "footnote") && (
        <Reveal>
          <p style={{ color: "var(--duga-ink-2)", fontSize: 13, textAlign: "center", marginTop: 32 }}>{blockText(copy, "footnote")}</p>
        </Reveal>
      )}
    </>
  );
}
