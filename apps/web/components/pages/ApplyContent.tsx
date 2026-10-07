"use client";

import Photo from "@/components/Photo";
import ApplicationForm from "@/components/ApplicationForm";
import { Reveal } from "@/components/motion";
import { useBrand, usePageBlocks } from "@/lib/brand-context";
import { blockList, blockText as t } from "@duga/core";

export default function ApplyContent() {
  const { config } = useBrand();
  const page = usePageBlocks("apply");
  const prep = page.prep && !page.prep.hidden ? page.prep : null;

  return (
    <section className="pr2p-section">
      <div className="pr2p-container">
        <div className={prep ? "pr2p-grid-2" : undefined} style={prep ? undefined : { maxWidth: 720, margin: "0 auto" }}>
          <Reveal variant="right" delay={80}>
            <div>
              <div className="pr2p-form-card">
                <h3 style={{ fontFamily: "var(--duga-font-display)", fontSize: 21, fontWeight: 600, color: "var(--duga-primary-ink)", marginBottom: 18 }}>
                  {t(page.form, "heading")}
                </h3>
                <ApplicationForm />
              </div>
            </div>
          </Reveal>
          {prep && (
            <Reveal variant="left">
              <div>
                {t(prep, "kicker") && <span className="pr2p-kicker">{t(prep, "kicker")}</span>}
                <h2 className="pr2p-h2" style={{ marginBottom: 22 }}>{t(prep, "heading")}</h2>
                <div className="pr2p-form-card">
                  <ul className="pr2p-check-list">
                    {blockList(prep, "items").map((r, i) => (
                      <li key={i}>{r}</li>
                    ))}
                  </ul>
                </div>
                {t(prep, "note") && <p style={{ marginTop: 18, color: "var(--duga-ink)", fontSize: 14.5, lineHeight: 1.6 }}>{t(prep, "note")}</p>}
                {t(prep, "image") && (
                  <div style={{ marginTop: 24, maxWidth: 320 }}>
                    <div className="pr2p-map-wrap">
                      <Photo src={t(prep, "image")} alt={`A ${config.shortName} student`} ratio="wide" caption={t(prep, "caption") || undefined} />
                    </div>
                  </div>
                )}
              </div>
            </Reveal>
          )}
        </div>
      </div>
    </section>
  );
}
