"use client";

import { Reveal } from "@/components/motion";
import { usePageBlocks } from "@/lib/brand-context";
import { blockCards, blockText as t, cardText } from "@duga/core";

export default function GraduatesContent() {
  const page = usePageBlocks("graduates");
  const shown = (id: string) => (page[id] && !page[id].hidden ? page[id] : null);
  const stats = blockCards(shown("stats"), "cards");
  const intro = shown("intro");
  const voices = shown("voices");
  const graduates = blockCards(intro, "cards");
  const voiceCards = blockCards(voices, "cards");

  return (
    <>
      {stats.length > 0 && (
        <section className="pr2p-section" style={{ paddingBottom: 0 }}>
          <div className="pr2p-container">
            <div className="pr2p-stat-band">
              {stats.map((s) => (
                <div className="pr2p-stat-band__item" key={s.id}>
                  <strong>{cardText(s, "title")}</strong>
                  <span>{cardText(s, "subtitle")}</span>
                </div>
              ))}
            </div>
          </div>
        </section>
      )}

      {intro && (
        <section className="pr2p-section">
          <div className="pr2p-container">
            <div className="pr2p-head">
              {t(intro, "kicker") && <span className="pr2p-kicker">{t(intro, "kicker")}</span>}
              <h2 className="pr2p-h2">
                {t(intro, "heading")}
                {t(intro, "emphasis") && <em>{t(intro, "emphasis")}</em>}
              </h2>
              {t(intro, "text") && <p className="pr2p-lead">{t(intro, "text")}</p>}
            </div>

            {graduates.length > 0 ? (
              <div className="pr2p-grid-3" style={{ rowGap: 20 }}>
                {graduates.map((g, i) => (
                  <Reveal key={g.id} delay={i * 60}>
                    <div className="pr2p-graduate">
                      <div className="pr2p-graduate__avatar" aria-hidden="true">
                        {cardText(g, "title")
                          .split(" ")
                          .map((w) => w[0])
                          .slice(0, 2)
                          .join("")}
                      </div>
                      <div>
                        <h3>{cardText(g, "title")}</h3>
                        <div className="pr2p-graduate__meta">{cardText(g, "subtitle")}</div>
                        <p>{cardText(g, "text")}</p>
                        {cardText(g, "meta") && <div className="pr2p-graduate__uni">→ {cardText(g, "meta")}</div>}
                      </div>
                    </div>
                  </Reveal>
                ))}
              </div>
            ) : (
              t(intro, "emptyText") && (
                <div className="pr2p-card" style={{ textAlign: "center", maxWidth: 560, margin: "0 auto" }}>
                  <p style={{ margin: 0 }}>{t(intro, "emptyText")}</p>
                </div>
              )
            )}
          </div>
        </section>
      )}

      {voices && voiceCards.length > 0 && (
        <section className="pr2p-section pr2p-section--soft">
          <div className="pr2p-container">
            <div className="pr2p-head">
              {t(voices, "kicker") && <span className="pr2p-kicker">{t(voices, "kicker")}</span>}
              <h2 className="pr2p-h2">{t(voices, "heading")}</h2>
            </div>
            <div className="pr2p-grid-3">
              {voiceCards.map((v, i) => (
                <Reveal key={v.id} delay={i * 80}>
                  <figure className="pr2p-quote">
                    <blockquote>&ldquo;{cardText(v, "text")}&rdquo;</blockquote>
                    <footer>
                      <strong>{cardText(v, "title")}</strong>
                      <span>{cardText(v, "subtitle")}</span>
                    </footer>
                  </figure>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}
    </>
  );
}
