"use client";

import { Reveal } from "@/components/motion";
import { useBrand } from "@/lib/brand-context";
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
          <Reveal key={sub} delay={(i % 8) * 50}>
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

export default function SubjectsGrid({ primary, jss, sss }: { primary: string[]; jss: string[]; sss: string[] }) {
  const { brand } = useBrand();

  if (brand === "PRIMARY") {
    return <SubjectCards items={primary} />;
  }

  return (
    <div className="pr2p-grid-2" style={{ alignItems: "start" }}>
      <Reveal>
        <div>
          <h3 style={{ fontFamily: "var(--duga-font-display)", fontSize: 18, fontWeight: 600, color: "var(--duga-primary-ink)", marginBottom: 16 }}>Junior Secondary (JSS)</h3>
          <SubjectCards items={jss} />
        </div>
      </Reveal>
      <Reveal delay={100}>
        <div>
          <h3 style={{ fontFamily: "var(--duga-font-display)", fontSize: 18, fontWeight: 600, color: "var(--duga-primary-ink)", marginBottom: 16 }}>Senior Secondary (SSS)</h3>
          <SubjectCards items={sss} />
        </div>
      </Reveal>
    </div>
  );
}
