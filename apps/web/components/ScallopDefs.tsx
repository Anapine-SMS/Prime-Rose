// Generates a proper all-around scalloped ("postage stamp") clip-path — a
// continuous ring of small bumps along all four edges, not just notched
// corners. clipPathUnits="objectBoundingBox" (0..1 space) makes it apply
// cleanly to any element size via plain CSS `clip-path: url(#id)`.
function scallopPath(nTop: number, nSide: number): string {
  const rTop = 1 / (nTop * 2);
  const rSide = 1 / (nSide * 2);
  let d = "M0,0";
  for (let i = 0; i < nTop; i++) d += ` A${rTop},${rTop} 0 0 1 ${(i + 1) * rTop * 2},0`;
  for (let i = 0; i < nSide; i++) d += ` A${rSide},${rSide} 0 0 1 1,${(i + 1) * rSide * 2}`;
  for (let i = 0; i < nTop; i++) d += ` A${rTop},${rTop} 0 0 1 ${1 - (i + 1) * rTop * 2},1`;
  for (let i = 0; i < nSide; i++) d += ` A${rSide},${rSide} 0 0 1 0,${1 - (i + 1) * rSide * 2}`;
  d += " Z";
  return d;
}

// A sawtooth/zigzag edge along the bottom of a rect only — top/left/right
// stay straight. `depth` is the tooth depth as a fraction of the element's
// own height (objectBoundingBox units), so it stays proportional at any size.
function zigzagBottomPath(teeth: number, depth: number): string {
  const step = 1 / teeth;
  let d = `M0,0 L1,0 L1,${1 - depth}`;
  for (let i = 0; i < teeth; i++) {
    const xRight = 1 - i * step;
    const xMid = xRight - step / 2;
    const xLeft = xRight - step;
    d += ` L${xMid},1 L${Math.max(0, xLeft)},${1 - depth}`;
  }
  d += " L0,0 Z";
  return d;
}

// Mirror of zigzagBottomPath — sawtooth carved out of the TOP edge only,
// so a section transitions from the page background into a colored band
// with the same jagged seam (used to bookend the footer with the hero).
function zigzagTopPath(teeth: number, depth: number): string {
  const step = 1 / teeth;
  let d = `M0,${depth}`;
  for (let i = 0; i < teeth; i++) {
    const xLeft = i * step;
    const xMid = xLeft + step / 2;
    const xRight = Math.min(1, xLeft + step);
    d += ` L${xMid},0 L${xRight},${depth}`;
  }
  d += ` L1,1 L0,1 Z`;
  return d;
}

// Rendered once (invisible, 0x0) so any element anywhere on the page can
// reference these clip-paths via CSS `clip-path: url(#pr-scallop-photo)`.
export default function ScallopDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <clipPath id="pr-scallop-photo" clipPathUnits="objectBoundingBox">
          <path d={scallopPath(9, 8)} />
        </clipPath>
        <clipPath id="pr-scallop-card" clipPathUnits="objectBoundingBox">
          <path d={scallopPath(11, 6)} />
        </clipPath>
        <clipPath id="pr-zigzag-bottom" clipPathUnits="objectBoundingBox">
          <path d={zigzagBottomPath(26, 0.035)} />
        </clipPath>
        <clipPath id="pr-zigzag-bottom-flip" clipPathUnits="objectBoundingBox">
          <path d={zigzagTopPath(26, 0.02)} />
        </clipPath>
      </defs>
    </svg>
  );
}
