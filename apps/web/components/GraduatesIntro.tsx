"use client";

import { useBrand } from "@/lib/brand-context";

// Prime Rose (Nursery/Primary) doesn't send "graduates" to university — its
// leavers proceed to secondary school. Unicorn Cosmopolitan (Secondary)
// leavers sit WAEC/NECO and proceed to tertiary institutions.
export default function GraduatesIntro() {
  const { brand } = useBrand();
  const copy =
    brand === "PRIMARY"
      ? {
          eyebrow: "Primary Leavers",
          heading: "Strong foundations, ",
          emphasis: "every step of the way",
          text: "A selection of our recent Grade 6 leavers and the secondary schools they have proceeded to.",
        }
      : {
          eyebrow: "Recent Graduates",
          heading: "Class of excellence, ",
          emphasis: "year after year",
          text: "A selection of our recent Senior Secondary graduates and the universities they have gone on to.",
        };
  return (
    <div className="pr2p-head">
      <span className="pr2p-kicker">{copy.eyebrow}</span>
      <h2 className="pr2p-h2">
        {copy.heading}
        <em>{copy.emphasis}</em>
      </h2>
      <p className="pr2p-lead">{copy.text}</p>
    </div>
  );
}
