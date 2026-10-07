"use client";

import { Reveal } from "@/components/motion";
import { Book, Ruler, Beaker, Monitor, Globe, Heart, Spark, Trophy, type IconProps } from "@/components/icons";
import type { ReactElement } from "react";

const ICON_RULES: Array<{ test: RegExp; Icon: (p: IconProps) => ReactElement }> = [
  { test: /math/i, Icon: Ruler },
  { test: /science|biology|physics|chemistry/i, Icon: Beaker },
  { test: /computer|coding|robotics|ict/i, Icon: Monitor },
  { test: /social|civic|government|economics|commerce/i, Icon: Globe },
  { test: /religious|crs/i, Icon: Heart },
  { test: /art|music/i, Icon: Spark },
  { test: /physical|health|athletics/i, Icon: Trophy },
];

function iconFor(subject: string) {
  return ICON_RULES.find((r) => r.test.test(subject))?.Icon ?? Book;
}

function SubjectCards({ items }: { items: string[] }) {
  return (
    <div className="pr2p-subject-grid">
      {items.map((sub, i) => {
        const Icon = iconFor(sub);
        return (
          <Reveal key={`${i}-${sub}`} delay={(i % 8) * 50}>
            <div className="pr2p-subject-card">
              <div className="pr2p-subject-card__icon"><Icon size={20} /></div>
              <span>{sub}</span>
            </div>
          </Reveal>
        );
      })}
    </div>
  );
}

/** One grid per group; two groups (JSS / SSS) sit side by side with headings. */
export default function SubjectsGrid({ groups }: { groups: Array<{ heading?: string; items: string[] }> }) {
  const visible = groups.filter((g) => g.items.length > 0);
  if (visible.length === 1 && !visible[0]!.heading) return <SubjectCards items={visible[0]!.items} />;

  return (
    <div className={visible.length > 1 ? "pr2p-grid-2" : undefined} style={{ alignItems: "start" }}>
      {visible.map((g, i) => (
        <Reveal key={i} delay={i * 100}>
          <div>
            {g.heading && (
              <h3 style={{ fontFamily: "var(--duga-font-display)", fontSize: 18, fontWeight: 600, color: "var(--duga-primary-ink)", marginBottom: 16 }}>{g.heading}</h3>
            )}
            <SubjectCards items={g.items} />
          </div>
        </Reveal>
      ))}
    </div>
  );
}
