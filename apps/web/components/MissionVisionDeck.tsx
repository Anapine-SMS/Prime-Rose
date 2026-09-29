"use client";

import { useState } from "react";
import { ArrowLeft, ArrowRight, Target, Spark } from "@/components/icons";

export default function MissionVisionDeck({
  visionHeading,
  visionText,
  missionHeading,
  missionText,
}: {
  visionHeading: string;
  visionText: string;
  missionHeading: string;
  missionText: string;
}) {
  const cards = [
    { heading: visionHeading, text: visionText, Icon: Spark },
    { heading: missionHeading, text: missionText, Icon: Target },
  ];
  const [i, setI] = useState(0);
  const card = cards[i % cards.length]!;

  return (
    <div className="pr2-deck pr2p-mv-deck">
      <div className="pr2-stamp pr2-stamp--peek pr2-stamp--left" aria-hidden="true" />
      <div className="pr2-stamp pr2-stamp--peek pr2-stamp--right" aria-hidden="true" />
      <div className="pr2-stamp pr2p-mv-deck__card">
        <div className="pr2p-card__icon">
          <card.Icon size={24} />
        </div>
        <h3>{card.heading}</h3>
        <p>{card.text}</p>
      </div>
      <div className="pr2-deck__nav">
        <button onClick={() => setI((v) => (v - 1 + cards.length) % cards.length)} aria-label="Previous">
          <ArrowLeft size={18} />
        </button>
        <button className="active" onClick={() => setI((v) => (v + 1) % cards.length)} aria-label="Next">
          <ArrowRight size={18} />
        </button>
      </div>
    </div>
  );
}
