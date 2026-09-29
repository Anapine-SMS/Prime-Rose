"use client";

import type { PageCard } from "@duga/core";
import { useBrand } from "@/lib/brand-context";

// Drops any milestone that names the OTHER sub-brand (e.g. Prime Rose
// viewers never see "Unicorn Cosmopolitan College Launched"), since the
// timeline is shared CMS data covering the whole compound's history.
export default function BrandTimeline({ items }: { items: PageCard[] }) {
  const { brand } = useBrand();
  const otherName = brand === "PRIMARY" ? "unicorn" : "prime rose";
  const filtered = items.filter((t) => !`${t.title ?? ""} ${t.text ?? ""}`.toLowerCase().includes(otherName));

  return (
    <div className="mkt-timeline">
      {filtered.map((t) => (
        <div key={t.id} className="mkt-timeline-item">
          <h4>
            {t.meta} — {t.title}
          </h4>
          <p>{t.text}</p>
        </div>
      ))}
    </div>
  );
}
