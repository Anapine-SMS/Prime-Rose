// Same generator as the public website's ScallopDefs — a continuous ring of
// small bumps along all four edges, plus a sawtooth edge — so the portal's
// login screen can use the exact same "wavy" visual language as the site.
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

function zigzagRightPath(teeth: number, depth: number): string {
  const step = 1 / teeth;
  let d = `M0,0 L${1 - depth},0`;
  for (let i = 0; i < teeth; i++) {
    const yTop = i * step;
    const yMid = yTop + step / 2;
    const yBottom = Math.min(1, yTop + step);
    d += ` L1,${yMid} L${1 - depth},${yBottom}`;
  }
  d += " L0,1 Z";
  return d;
}

// Same sawtooth-bottom shape as the public website's hero band.
function zigzagBottomPath(teeth: number, depth: number): string {
  const step = 1 / teeth;
  let d = "M0,0 L1,0 L1," + (1 - depth);
  for (let i = 0; i < teeth; i++) {
    const xRight = 1 - i * step;
    const xMid = xRight - step / 2;
    const xLeft = xRight - step;
    d += ` L${xMid},1 L${Math.max(0, xLeft)},${1 - depth}`;
  }
  d += " L0,0 Z";
  return d;
}

// A smooth, rounded sine-wave bottom edge — gentle undulating curve rather
// than sharp zigzag teeth, per the hand-drawn reference.
function wavyBottomPath(cycles: number, amplitude: number, baseline: number): string {
  const steps = 120;
  let d = "M0,0 L1,0";
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = 1 - t;
    const y = baseline + amplitude * Math.sin(2 * Math.PI * cycles * t + Math.PI / 2);
    d += ` L${x.toFixed(4)},${y.toFixed(4)}`;
  }
  d += " Z";
  return d;
}

export default function ScallopDefs() {
  return (
    <svg width="0" height="0" style={{ position: "absolute" }} aria-hidden="true">
      <defs>
        <clipPath id="pr-login-scallop" clipPathUnits="objectBoundingBox">
          <path d={scallopPath(9, 8)} />
        </clipPath>
        <clipPath id="pr-login-zigzag" clipPathUnits="objectBoundingBox">
          <path d={zigzagRightPath(20, 0.03)} />
        </clipPath>
        <clipPath id="pr-login-zigzag-bottom" clipPathUnits="objectBoundingBox">
          <path d={zigzagBottomPath(24, 0.045)} />
        </clipPath>
        <clipPath id="pr-login-wave-bottom" clipPathUnits="objectBoundingBox">
          <path d={wavyBottomPath(2.5, 0.05, 0.9)} />
        </clipPath>
      </defs>
    </svg>
  );
}
