"use client";

import type { PageCard } from "@duga/core";
import { Shield } from "@/components/icons";

// Both sub-brands only hold state Ministry of Education recognition —
// no WAEC/NECO/BEC badges on either school's About page.
export default function BrandAccreditation({ items }: { items: PageCard[] }) {
  const filtered = items.filter((a) => /ministry of education/i.test(a.title ?? ""));

  return (
    <div className="pr2p-badge-grid" style={filtered.length === 1 ? { maxWidth: 260, margin: "0 auto" } : undefined}>
      {filtered.map((a) => (
        <div key={a.id} className="pr2p-badge">
          {a.image ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={a.image} alt="" style={{ height: 40, margin: "0 auto 14px", display: "block" }} />
          ) : (
            <div className="pr2p-badge__icon"><Shield size={22} /></div>
          )}
          <p>{a.title}</p>
        </div>
      ))}
    </div>
  );
}
