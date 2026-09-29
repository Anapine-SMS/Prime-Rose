"use client";

import { useBrand } from "@/lib/brand-context";

// Some admission requirements only apply to Secondary entry (BECE results
// for JSS1/SSS1 applicants) — hidden for Prime Rose (Primary) since it never
// admits at those levels. Detected by content rather than a rigid field so
// admins can still free-type the requirements list from the CMS.
export default function RequirementsList({ requirements }: { requirements: string[] }) {
  const { brand } = useBrand();
  const items = brand === "PRIMARY" ? requirements.filter((r) => !/bece/i.test(r)) : requirements;
  return (
    <ul className="pr2p-check-list">
      {items.map((r) => (
        <li key={r}>{r}</li>
      ))}
    </ul>
  );
}
