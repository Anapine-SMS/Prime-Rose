"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight } from "@/components/icons";
import { BlockIcon } from "@/components/blocks";

export default function MissionVisionDeck({ cards }: { cards: Array<{ heading: string; text: string; icon: string }> }) {
  const [i, setI] = useState(0);
  if (cards.length === 0) return null;
  const card = cards[i % cards.length]!;

  return (
    <div className="pr2-deck pr2p-mv-deck">
      <div className="pr2-stamp pr2-stamp--peek pr2-stamp--left" aria-hidden="true" />
      <div className="pr2-stamp pr2-stamp--peek pr2-stamp--right" aria-hidden="true" />
      <div className="pr2-stamp pr2p-mv-deck__card">
        <div className="pr2p-card__icon">
          <BlockIcon name={card.icon} size={24} />
        </div>
        <h3>{card.heading}</h3>
        <p>{card.text}</p>
      </div>
      {cards.length > 1 && (
        <div className="pr2-deck__nav">
          <button onClick={() => setI((v) => (v - 1 + cards.length) % cards.length)} aria-label="Previous">
            <ArrowLeft size={18} />
          </button>
          <button className="active" onClick={() => setI((v) => (v + 1) % cards.length)} aria-label="Next">
            <ArrowRight size={18} />
          </button>
        </div>
      )}
    </div>
  );
}
