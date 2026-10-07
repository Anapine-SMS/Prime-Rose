"use client";

import Photo from "@/components/Photo";
import { Reveal } from "@/components/motion";
import { ArrowRight, Spark } from "@/components/icons";
import { BlockIcon, BlockLink, SectionHead } from "@/components/blocks";
import { useBrand, usePageBlocks } from "@/lib/brand-context";
import { blockCards, blockList, blockText as t, cardText } from "@duga/core";

export default function AdmissionsContent() {
  const { config } = useBrand();
  const page = usePageBlocks("admissions");
  const shown = (id: string) => (page[id] && !page[id].hidden ? page[id] : null);
  const steps = shown("steps");
  const requirements = shown("requirements");
  const applyBox = shown("applyBox");
  const fees = shown("fees");
  const plans = blockCards(fees, "cards");
  const planGrid = plans.length >= 3 ? "pr2p-grid-3" : "pr2p-grid-2";

  return (
    <>
      {(steps || requirements || applyBox) && (
        <section className="pr2p-section">
          <div className="pr2p-container">
            <div className={steps && (requirements || applyBox) ? "pr2p-grid-2" : undefined}>
              {steps && (
                <Reveal variant="left">
                  <div>
                    {t(steps, "kicker") && <span className="pr2p-kicker">{t(steps, "kicker")}</span>}
                    <h2 className="pr2p-h2" style={{ marginBottom: 34 }}>{t(steps, "heading")}</h2>
                    <div className="pr2p-timeline">
                      {blockCards(steps, "cards").map((s, i) => (
                        <div key={s.id} className="pr2p-timeline-item">
                          <h4>
                            {String(i + 1).padStart(2, "0")}. {cardText(s, "title")}
                          </h4>
                          <p>{cardText(s, "text")}</p>
                        </div>
                      ))}
                    </div>
                  </div>
                </Reveal>
              )}
              {(requirements || applyBox) && (
                <Reveal variant="right" delay={100}>
                  <div>
                    {requirements && (
                      <>
                        {t(requirements, "kicker") && <span className="pr2p-kicker">{t(requirements, "kicker")}</span>}
                        <h2 className="pr2p-h2" style={{ marginBottom: 30 }}>{t(requirements, "heading")}</h2>
                        <div className="pr2p-form-card">
                          <ul className="pr2p-check-list">
                            {blockList(requirements, "items").map((r, i) => (
                              <li key={i}>{r}</li>
                            ))}
                          </ul>
                        </div>
                      </>
                    )}
                    {applyBox && (
                      <div className="pr2p-card" style={{ marginTop: requirements ? 24 : 0, background: "var(--duga-primary)", color: "#fff" }}>
                        <h3 style={{ color: "#fff", display: "flex", gap: 10, alignItems: "center" }}>
                          <Spark size={18} /> {t(applyBox, "title")}
                        </h3>
                        <p style={{ color: "rgba(255,255,255,0.85)", margin: "8px 0 18px" }}>{t(applyBox, "text")}</p>
                        {t(applyBox, "buttonLabel") && (
                          <BlockLink link={t(applyBox, "buttonLink")} fallback="/apply" className="pr2-btn pr2-btn--light" style={{ display: "inline-flex" }}>
                            {t(applyBox, "buttonLabel")} <ArrowRight size={16} />
                          </BlockLink>
                        )}
                      </div>
                    )}
                  </div>
                </Reveal>
              )}
            </div>
          </div>
        </section>
      )}

      {fees && (
        <section className="pr2p-section pr2p-section--soft">
          <div className="pr2p-container">
            <SectionHead kicker={t(fees, "kicker")} heading={t(fees, "heading")} text={t(fees, "text")} />
            {plans.length > 0 && (
              <div className={planGrid} style={plans.length < 3 ? { maxWidth: 640, margin: "0 auto" } : undefined}>
                {plans.map((p, i) => (
                  <Reveal key={p.id} delay={(i % 3) * 100}>
                    <div className="pr2p-value-card">
                      <div className="pr2p-value-card__icon"><BlockIcon name={cardText(p, "icon")} /></div>
                      <h3>{cardText(p, "title")}</h3>
                      <p>{cardText(p, "text")}</p>
                    </div>
                  </Reveal>
                ))}
              </div>
            )}
            {t(fees, "image") && (
              <Reveal delay={120}>
                <div style={{ marginTop: 44, maxWidth: 640, marginLeft: "auto", marginRight: "auto" }}>
                  <div className="pr2p-map-wrap">
                    <Photo src={t(fees, "image")} alt={`${config.name} applicants welcome`} ratio="wide" caption={t(fees, "caption") || undefined} />
                  </div>
                </div>
              </Reveal>
            )}
          </div>
        </section>
      )}
    </>
  );
}
