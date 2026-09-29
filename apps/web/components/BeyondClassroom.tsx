"use client";

import { Reveal } from "@/components/motion";
import { useBrand } from "@/lib/brand-context";
import { Users, Trophy, Target, Spark, Book, Monitor } from "@/components/icons";
import Photo from "@/components/Photo";
import type { PageCard } from "@duga/core";

// Each sub-brand gets its own, age-appropriate set of extracurriculars —
// neither school has a science lab, so that's dropped for both.
const PRIMARY_EXTRAS = [
  { id: "px-1", title: "Clubs & Societies", text: "Debate, art, nature and story-time clubs for every interest.", Icon: Users },
  { id: "px-2", title: "Sports & Athletics", text: "Inter-house sports, football and daily physical education.", Icon: Trophy },
  { id: "px-3", title: "Quizzes & Competitions", text: "Spelling bees, abacus and inter-class quiz competitions.", Icon: Target },
  { id: "px-4", title: "Creative Arts", text: "Music, drama, craft and creative expression, every week.", Icon: Spark },
];

const SECONDARY_EXTRAS = [
  { id: "sx-1", title: "Digital, Coding & Robotics", text: "Hands-on computing, coding and robotics projects.", Icon: Monitor },
  { id: "sx-2", title: "Library & Reading Culture", text: "A well-stocked library and weekly reading periods.", Icon: Book },
  { id: "sx-3", title: "Clubs & Societies", text: "Debate, press, JETS, literary and drama clubs.", Icon: Users },
  { id: "sx-4", title: "Quizzes & Competitions", text: "Spelling bees, science fairs and maths olympiads.", Icon: Target },
  { id: "sx-5", title: "Sports & Athletics", text: "Inter-house sports, football, athletics and PE.", Icon: Trophy },
];

function ExtrasGrid({ items }: { items: typeof PRIMARY_EXTRAS }) {
  return (
    <div className="pr2p-grid-3" style={{ maxWidth: 900, margin: "0 auto" }}>
      {items.map((e, i) => (
        <Reveal key={e.id} delay={(i % 4) * 90}>
          <div className="pr2p-value-card">
            <div className="pr2p-value-card__icon"><e.Icon size={22} /></div>
            <h3>{e.title}</h3>
            <p>{e.text}</p>
          </div>
        </Reveal>
      ))}
    </div>
  );
}

export default function BeyondClassroom({
  primaryImage1,
  primaryImage2,
  secondaryImage1,
  secondaryImage2,
}: {
  primaryImage1: string;
  primaryImage2: string;
  secondaryImage1: string;
  secondaryImage2: string;
}) {
  const { brand } = useBrand();

  if (brand === "PRIMARY") {
    return (
      <>
        <ExtrasGrid items={PRIMARY_EXTRAS} />
        <Reveal delay={100}>
          <div className="pr2p-grid-2" style={{ marginTop: 44 }}>
            <div className="pr2p-map-wrap"><Photo src={primaryImage1} alt="A Prime Rose pupil enjoying a club activity" ratio="wide" caption="Clubs & creativity" fit /></div>
            <div className="pr2p-map-wrap"><Photo src={primaryImage2} alt="A Prime Rose pupil at play" ratio="wide" caption="Sport & play" fit /></div>
          </div>
        </Reveal>
      </>
    );
  }

  return (
    <>
      <ExtrasGrid items={SECONDARY_EXTRAS} />
      <Reveal delay={100}>
        <div className="pr2p-grid-2" style={{ marginTop: 44 }}>
          <div className="pr2p-map-wrap"><Photo src={secondaryImage1} alt="A secondary school boy in uniform" ratio="wide" caption="Pride in uniform" fit /></div>
          <div className="pr2p-map-wrap"><Photo src={secondaryImage2} alt="A secondary student reading" ratio="wide" caption="The joy of learning" fit /></div>
        </div>
      </Reveal>
    </>
  );
}
