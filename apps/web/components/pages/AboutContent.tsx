"use client";

import Photo from "@/components/Photo";
import { Reveal } from "@/components/motion";
import { ArrowRight, Shield } from "@/components/icons";
import { BlockLink, SectionHead } from "@/components/blocks";
import MissionVisionDeck from "@/components/MissionVisionDeck";
import FounderMessage from "@/components/FounderMessage";
import { useBrand, usePageBlocks } from "@/lib/brand-context";
import { blockCards, blockText as t, cardText, paragraphs } from "@duga/core";

export default function AboutContent() {
  const { config } = useBrand();
  const page = usePageBlocks("about");
  const shown = (id: string) => (page[id] && !page[id].hidden ? page[id] : null);
  const story = shown("story");
  const purpose = shown("purpose");
  const values = shown("values");
  const founder = shown("founder");
  const accreditation = shown("accreditation");
  const accreditCards = blockCards(accreditation, "cards");

  return (
    <>
      {story && (
        <section className="pr2p-section">
          <div className="pr2p-container">
            <div className="pr2p-grid-2" style={{ alignItems: "center" }}>
              <Reveal variant="left">
                <div>
                  {t(story, "kicker") && <span className="pr2p-kicker">{t(story, "kicker")}</span>}
                  <h2 className="pr2p-h2" style={{ marginBottom: 18 }}>{t(story, "heading")}</h2>
                  {paragraphs(t(story, "text")).map((p, i) => (
                    <p key={i} style={{ color: "var(--duga-ink-2)", lineHeight: 1.8, marginTop: i ? 14 : 0 }}>{p}</p>
                  ))}
                  {t(story, "buttonLabel") && (
                    <BlockLink link={t(story, "buttonLink")} fallback="/apply" className="pr2-btn pr2-btn--solid" style={{ marginTop: 26 }}>
                      {t(story, "buttonLabel")} <ArrowRight size={16} />
                    </BlockLink>
                  )}
                </div>
              </Reveal>
              {t(story, "image") && (
                <Reveal variant="right" delay={100}>
                  <Photo src={t(story, "image")} alt={`Pupils of ${config.name}`} ratio="tall" caption={t(story, "caption") || undefined} className="pr2p-map-wrap" />
                </Reveal>
              )}
            </div>
          </div>
        </section>
      )}

      {purpose && (
        <section className="pr2p-section pr2p-section--soft">
          <div className="pr2p-container">
            <div className="pr2p-grid-2" style={{ alignItems: "center" }}>
              <Reveal>
                <div>
                  {t(purpose, "kicker") && <span className="pr2p-kicker">{t(purpose, "kicker")}</span>}
                  <h2 className="pr2p-h2" style={{ marginBottom: 14 }}>{t(purpose, "heading")}</h2>
                  {t(purpose, "text") && <p className="pr2p-lead">{t(purpose, "text")}</p>}
                </div>
              </Reveal>
              <Reveal delay={100}>
                <MissionVisionDeck
                  cards={blockCards(purpose, "cards").map((c) => ({ heading: cardText(c, "title"), text: cardText(c, "text"), icon: cardText(c, "icon") }))}
                />
              </Reveal>
            </div>
          </div>
        </section>
      )}

      {values && (
        <section className="pr2p-section">
          <div className="pr2p-container">
            <SectionHead kicker={t(values, "kicker")} heading={t(values, "heading")} />
            <div className="pr2p-value-grid">
              {blockCards(values, "cards").map((v, i) => (
                <Reveal key={v.id} delay={i * 80}>
                  <div className="pr2p-value-card">
                    <div className="pr2p-value-card__icon"><Shield size={22} /></div>
                    <h3>{cardText(v, "title")}</h3>
                    <p>{cardText(v, "text")}</p>
                  </div>
                </Reveal>
              ))}
            </div>
          </div>
        </section>
      )}

      {founder && (
        <section className="pr2p-section pr2p-section--soft">
          <div className="pr2p-container" style={{ maxWidth: 760 }}>
            <Reveal>
              <FounderMessage
                kicker={t(founder, "kicker")}
                heading={t(founder, "heading")}
                message={t(founder, "message")}
                name={t(founder, "name")}
                title={t(founder, "title")}
                image={t(founder, "image")}
              />
            </Reveal>
          </div>
        </section>
      )}

      {accreditation && (
        <section className="pr2p-section">
          <div className="pr2p-container">
            <SectionHead kicker={t(accreditation, "kicker")} heading={t(accreditation, "heading")} />
            <Reveal delay={80}>
              <div className="pr2p-badge-grid" style={accreditCards.length === 1 ? { maxWidth: 260, margin: "0 auto" } : undefined}>
                {accreditCards.map((a) => (
                  <div key={a.id} className="pr2p-badge">
                    {cardText(a, "image") ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={cardText(a, "image")} alt="" style={{ height: 40, margin: "0 auto 14px", display: "block" }} />
                    ) : (
                      <div className="pr2p-badge__icon"><Shield size={22} /></div>
                    )}
                    <p>{cardText(a, "title")}</p>
                  </div>
                ))}
              </div>
            </Reveal>
            {t(accreditation, "buttonLabel") && (
              <Reveal>
                <div style={{ textAlign: "center", marginTop: 44 }}>
                  <BlockLink link={t(accreditation, "buttonLink")} fallback="/apply" className="pr2-btn pr2-btn--solid">
                    {t(accreditation, "buttonLabel")} <ArrowRight size={17} />
                  </BlockLink>
                </div>
              </Reveal>
            )}
          </div>
        </section>
      )}
    </>
  );
}
