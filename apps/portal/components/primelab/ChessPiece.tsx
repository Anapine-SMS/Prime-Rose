import { useId } from "react";
import type { Color, PieceSymbol } from "chess.js";

const body: Record<PieceSymbol, string> = {
  p: "M23 43c0-7 5-12 5-19h8c0 7 5 12 5 19z",
  n: "M20 43c0-11 7-15 13-21l-11 4-5-5 10-12 10-1 1-5 8 8c4 4 5 10 5 15l-2 17z",
  b: "M21 43c3-5 7-13 7-19-7-5-4-12 4-18 8 6 11 13 4 18 0 6 4 14 7 19z",
  r: "M20 43l5-21-5-5V8h7v6h4V8h5v6h4V8h6v9l-5 5 4 21z",
  q: "M21 43c3-8 4-14 4-19l-9-13 4-3 8 9 4-13 4 13 8-9 4 3-9 13c0 5 1 11 4 19z",
  k: "M21 43c3-6 5-13 5-19l-7-6c-2-5 3-8 8-5l5 4 5-4c5-3 10 0 8 5l-7 6c0 6 2 13 5 19z",
};

export function ChessPiece({ type, color }: { type: PieceSymbol; color: Color }) {
  const id = useId();
  const light = color === "w" ? "#fff5d4" : "#858484";
  const dark = color === "w" ? "#9b7850" : "#10131b";
  const outline = color === "w" ? "#6b4f33" : "#05080d";
  const material = `url(#${id})`;

  return <svg viewBox="0 0 64 64" aria-hidden="true" className="arcade-chess-piece">
    <defs><linearGradient id={id} x1="15%" y1="20%" x2="85%" y2="85%">
      <stop stopColor={light} /><stop offset=".88" stopColor={dark} />
    </linearGradient></defs>
    <ellipse cx="34" cy="55" rx="24" ry="5" fill="#2b1a1280" />
    <g fill={material} stroke={outline} strokeWidth="1.6" strokeLinejoin="round">
      <path d={body[type]} />
      {type === "p" && <circle cx="32" cy="16" r="9" />}
      {type === "k" && <path d="M29 5h6v5h6v5h-6v5h-6v-5h-6v-5h6z" />}
      <path d="M21 39h22l6 7v4H15v-4z" />
      <path d="M15 48h34l4 4v4H11v-4z" />
      <path d="M12 55h40l4 4H8z" />
    </g>
    {type === "b" && <path d="M33 9l-5 8" stroke={outline} strokeWidth="2" strokeLinecap="round" />}
    {type === "n" && <circle cx="32" cy="15" r="1.8" fill={outline} />}
    {type === "q" && [18,32,46].map((x, i) => <circle key={x} cx={x} cy={i === 1 ? 5 : 10} r="3" fill={material} stroke={outline} />)}
  </svg>;
}
