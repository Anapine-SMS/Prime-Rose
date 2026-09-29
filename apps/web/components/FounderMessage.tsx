"use client";

import Photo from "@/components/Photo";
import { useBrand } from "@/lib/brand-context";

export default function FounderMessage({
  kicker,
  heading,
  message,
  name,
  title,
  image,
}: {
  kicker: string;
  heading: string;
  message: string;
  name: string;
  title: string;
  image: string;
}) {
  const { config } = useBrand();
  return (
    <div>
      <span className="pr2p-kicker">{kicker}</span>
      <h2 className="pr2p-h2" style={{ marginBottom: 24 }}>{heading}</h2>
      <div className="pr2p-card" style={{ display: "flex", gap: 22, alignItems: "flex-start", flexWrap: "wrap" }}>
        {image ? (
          <div className="pr2p-map-wrap" style={{ width: 110, flexShrink: 0 }}>
            <Photo src={image} alt={`${name}, ${config.name}`} ratio="square" />
          </div>
        ) : (
          <div className="pr2p-team-card__avatar--fallback" style={{ width: 90, height: 90, fontSize: 30, flexShrink: 0 }}>
            {name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
          </div>
        )}
        <div style={{ flex: 1, minWidth: 200 }}>
          <p style={{ fontFamily: "var(--duga-font-display)", fontSize: 16, lineHeight: 1.7, color: "var(--duga-ink-2)", margin: "0 0 14px" }}>
            &ldquo;{message}&rdquo;
          </p>
          <strong style={{ display: "block", color: "var(--duga-primary-ink)", fontSize: 14.5 }}>{name}</strong>
          <span style={{ fontSize: 13, color: "var(--duga-muted)" }}>{title}, {config.shortName}</span>
        </div>
      </div>
    </div>
  );
}
