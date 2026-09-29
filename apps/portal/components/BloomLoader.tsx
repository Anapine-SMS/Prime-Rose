// Prime Rose Academy's loading mark — a blooming six-petal flower, replacing
// the previous crest animation. Pure SVG/CSS so it needs no video asset.
export function BloomLoader() {
  return (
    <svg className="pra-bloom" viewBox="0 0 100 100" width="88" height="88" aria-hidden="true">
      {[0, 60, 120, 180, 240, 300].map((deg, i) => (
        <g key={deg} transform={`rotate(${deg} 50 50)`}>
          <ellipse
            cx="50"
            cy="27"
            rx="10.5"
            ry="19"
            className="pra-bloom__petal"
            style={{ animationDelay: `${i * 0.11}s` }}
          />
        </g>
      ))}
      <circle cx="50" cy="50" r="8" className="pra-bloom__center" />
    </svg>
  );
}
