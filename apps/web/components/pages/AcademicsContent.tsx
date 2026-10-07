"use client";

import Photo from "@/components/Photo";
import { Reveal } from "@/components/motion";
import { ArrowRight } from "@/components/icons";
import { BlockIcon, BlockLink, SectionHead } from "@/components/blocks";
import SubjectsGrid from "@/components/SubjectsGrid";
import { useBrand, usePageBlocks } from "@/lib/brand-context";
import { blockCards, blockList, blockText as t, cardList, cardText, type BlockSection } from "@duga/core";

/** Two (or more) captioned photos under a section. */
export function PhotoPair({ section, altPrefix }: { section: BlockSection; altPrefix: string }) {
  const photos = blockCards(section, "photos").filter((p) => cardText(p, "image"));
  if (photos.length === 0) return null;
  return (
    <Reveal delay={80}>
      <div className="pr2p-grid-2" style={{ marginTop: 40 }}>
        {photos.map((p) => (
          <div key={p.id} className="pr2p-map-wrap">
            <Photo src={cardText(p, "image")} alt={cardText(p, "caption") || altPrefix} ratio="wide" caption={cardText(p, "caption") || undefined} fit />
          </div>
        ))}
      </div>
    </Reveal>
  );
}

export default function AcademicsContent() {
  const { brand, config } = useBrand();
  const page = usePageBlocks("academics");
  const shown = (id: string) => (page[id] && !page[id].hidden ? page[id] : null);
  const programmes = shown("programmes");
  const subjects = shown("subjects");
  const beyond = shown("beyond");
  const cta = shown("cta");

  const subjectGroups =
    brand === "PRIMARY"
      ? [{ items: blockList(subjects, "subjects") }]
      : [
          { heading: t(subjects, "jssHeading"), items: blockList(subjects, "jss") },
          { heading: t(subjects, "sssHeading"), items: blockList(subjects, "sss") },
        ];

  return (
    <>
      {programmes && (
        <section className={`pr2p-section${brand === "SECONDARY" ? " pr2p-section--soft" : ""}`} id={brand === "PRIMARY" ? "primary" : "secondary"}>
          <div className="pr2p-container">
            <SectionHead kicker={t(programmes, "kicker")} heading={t(programmes, "heading")} text={t(programmes, "text")} />
            <div className="pr2p-grid-3">
              {blockCards(programmes, "cards").map((p, i) => (
                <Reveal key={p.id} delay={i * 90}>
                  <div className="pr2p-card">
                    {cardText(p, "subtitle") && <span className="pr2p-tag">{cardText(p, "subtitle")}</span>}
                    <h3>{cardText(p, "title")}</h3>
                    <ul className="pr2p-check-list" style={{ marginTop: 14 }}>
                      {cardList(p, "list").map((pt, j) => (
                        <li key={j}>{pt}</li>
                      ))}
                    </ul>
                  </div>
                </Reveal>
              ))}
            </div>
            <PhotoPair section={programmes} altPrefix={`${config.name} classroom`} />
          </div>
        </section>
      )}

      {subjects && (
        <section className="pr2p-section">
          <div className="pr2p-container">
            <SectionHead kicker={t(subjects, "kicker")} heading={t(subjects, "heading")} />
            <SubjectsGrid groups={subjectGroups} />
          </div>
        </section>
      )}

      {beyond && (
        <section className="pr2p-section pr2p-section--soft">
          <div className="pr2p-container">
            <SectionHead kicker={t(beyond, "kicker")} heading={t(beyond, "heading")} text={t(beyond, "text")} />
            <div className="pr2p-grid-3" style={{ maxWidth: 900, margin: "0 auto" }}>
              {blockCards(beyond, "cards").map((e, i) => (
                <Reveal key={e.id} delay={(i % 4) * 90}>
                  <div className="pr2p-value-card">
                    <div className="pr2p-value-card__icon"><BlockIcon name={cardText(e, "icon")} /></div>
                    <h3>{cardText(e, "title")}</h3>
                    <p>{cardText(e, "text")}</p>
                  </div>
                </Reveal>
              ))}
            </div>
            <PhotoPair section={beyond} altPrefix={`${config.name} pupils`} />
          </div>
        </section>
      )}

      {cta && (
        <section className="pr2-section pr2-section--soft">
          <div className="pr2-container">
            <div className="pr2-cta">
              <div className="pr2-cta__blob" aria-hidden="true" />
              <div className="pr2-cta__body" style={{ maxWidth: "none", textAlign: "center", margin: "0 auto" }}>
                {t(cta, "kicker") && <span className="pr2p-hero__kicker">{t(cta, "kicker")}</span>}
                <h2>{t(cta, "heading")}</h2>
                {t(cta, "buttonLabel") && (
                  <div style={{ marginTop: 12 }}>
                    <BlockLink link={t(cta, "buttonLink")} fallback="/apply" className="pr2-btn pr2-btn--light">
                      {t(cta, "buttonLabel")} <ArrowRight size={17} />
                    </BlockLink>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      )}
    </>
  );
}
