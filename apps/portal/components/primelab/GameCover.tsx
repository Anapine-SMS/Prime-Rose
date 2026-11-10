import { useId } from "react";
import type { GameKind } from "../FunGames";

const themes: Record<GameKind, [string, string]> = {
  blocks: ["#195c74", "#132944"], line: ["#34465f", "#181f32"], tic: ["#305875", "#142136"],
  fruit: ["#ffd986", "#e88d58"], water: ["#4d3a89", "#1c163e"], sudoku: ["#edbb7e", "#9a572f"],
  slide: ["#3d59a0", "#1c2b59"], chess: ["#876044", "#342319"], scrabble: ["#58ad81", "#276044"], royal: ["#48339b", "#242461"],
};

function Block({ x, y, color, width = 20, height = 20 }: { x: number; y: number; color: string; width?: number; height?: number }) {
  return <g transform={`translate(${x} ${y})`}>
    <rect width={width} height={height} rx="3" fill={color} />
    <path d={`M2 2H${width - 2}L${width - 6} 6H6V${height - 6}L2 ${height - 2}Z`} fill="white" opacity=".32" />
    <path d={`M${width - 2} 2V${height - 2}H2L6 ${height - 6}H${width - 6}V6Z`} fill="#20142a" opacity=".28" />
  </g>;
}

export function GameCover({ kind }: { kind: GameKind }) {
  const id = useId();
  const [light, dark] = themes[kind];
  return <svg viewBox="0 0 240 120" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
    <defs>
      <linearGradient id={id} x2="1" y2="1" gradientUnits="objectBoundingBox"><stop stopColor={light} /><stop offset="1" stopColor={dark} /></linearGradient>
    </defs>
    <rect width="240" height="120" fill={`url(#${id})`} />
    <circle cx="32" cy="114" r="70" fill="#fff" opacity=".06" /><circle cx="221" cy="3" r="64" fill="#fff" opacity=".08" />
    {kind === "blocks" && <g transform="translate(50 12)">
      <rect x="-5" y="-5" width="150" height="106" rx="8" fill="#0e263d" />
      {Array.from({ length: 35 }, (_, i) => <rect key={i} x={i % 7 * 20} y={Math.floor(i / 7) * 20} width="18" height="18" rx="2" fill="#294f66" />)}
      {([[0,3],[1,3],[1,4],[2,4]] as const).map(([x,y]) => <Block key={x * 7 + y} x={x * 20} y={y * 20} color="#56d4ff" width={18} height={18} />)}
      {([[3,0],[3,1],[4,1],[5,1]] as const).map(([x,y]) => <Block key={x * 7 + y} x={x * 20} y={y * 20} color="#bd8dff" width={18} height={18} />)}
      {([[5,3],[6,3],[5,4],[6,4]] as const).map(([x,y]) => <Block key={x * 7 + y} x={x * 20} y={y * 20} color="#ffba49" width={18} height={18} />)}
    </g>}
    {kind === "line" && <g transform="translate(51 15)">
      {([[0,0],[1,0],[2,0],[3,0],[3,1],[3,2],[2,2],[1,2],[1,1],[2,1]] as const).map(([x,y]) =>
        <rect key={x * 4 + y} x={x * 35} y={y * 31} width="32" height="28" rx="6" fill={x === 2 && y === 1 ? "#60768f" : "#8a5936"} />)}
      <path d="M16 14H121V76H51V45" fill="none" stroke="#ffba64" strokeWidth="10" strokeLinejoin="round" strokeLinecap="round" />
      <circle cx="16" cy="14" r="8" fill="#ffe6af" /><circle cx="51" cy="45" r="6" fill="#fff5d7" />
    </g>}
    {kind === "tic" && <g transform="translate(74 13)">
      {Array.from({ length: 9 }, (_, i) => <rect key={i} x={i % 3 * 31} y={Math.floor(i / 3) * 32} width="28" height="28" rx="6" fill="#14233a" />)}
      <path d="M7 7l14 14m0-14L7 21m31 18l14 14m0-14L38 53m31 18l14 14m0-14L69 85" stroke="#ff8170" strokeWidth="5" strokeLinecap="round" />
      <g fill="none" stroke="#68dffc" strokeWidth="5"><circle cx="76" cy="14" r="7" /><circle cx="14" cy="46" r="7" /></g>
    </g>}
    {kind === "fruit" && <g>
      <path d="M47 30l9 77q1 5 9 5h110q8 0 9-5l9-77Z" fill="#ffefad" stroke="#fffbde" strokeWidth="4" />
      <path d="M120 35v37" stroke="#9e5683" strokeWidth="2" strokeDasharray="3 5" />
      {([[87,85,25,"#f99035"],[119,89,22,"#ef586b"],[155,86,24,"#8cbb49"],[120,22,13,"#627dee"]] as const).map(([x,y,r,fill]) => <g key={String(x) + y} transform={`translate(${x} ${y}) scale(${Number(r) / 22})`}>
        <circle r="22" fill={String(fill)} stroke="#923f553d" strokeWidth="2" /><ellipse cx="-8" cy="-9" rx="8" ry="5" fill="white" opacity=".37" />
        <circle cx="-7" cy="1" r="2" fill="#39243f" /><circle cx="7" cy="1" r="2" fill="#39243f" /><path d="M-4 6q4 5 8 0" stroke="#39243f" strokeWidth="2" fill="none" />
      </g>)}
    </g>}
    {kind === "water" && <g transform="translate(61 12)">
      {[["#f86a80","#ffcf46"],["#46c4ff","#a98aff","#f86a80"],["#ffcf46"]].map((colors, i) => <g key={i} transform={`translate(${i * 45} 0)`}>
        <path d="M0 6H30V77a15 15 0 0 1-30 0Z" fill="#ffffff17" />
        {colors.map((color, j) => <rect key={color} x="2" y={75 - j * 19} width="26" height="17" rx={j === 0 ? 8 : 2} fill={color} />)}
        <path d="M0 6H30V77a15 15 0 0 1-30 0ZM5 14v55" fill="none" stroke="#fff" strokeOpacity=".8" strokeWidth="2" />
      </g>)}
    </g>}
    {kind === "sudoku" && <g transform="translate(62 12)">
      {Array.from({ length: 24 }, (_, i) => <Block key={i} x={i % 6 * 20} y={Math.floor(i / 6) * 24} width={18} height={22} color={i === 9 ? "#ffda72" : "#f9d6ad"} />)}
      <path d="M59 0v94M0 47h118" stroke="#754523" strokeWidth="2" />
      <g fill="#633c25" fontSize="15" fontWeight="800" textAnchor="middle">
        {([[9,16,2],[49,16,5],[109,16,4],[69,40,6],[29,64,4],[89,64,2],[49,88,1],[109,88,5]] as const).map(([x,y,value]) => <text key={x * 100 + y} x={x} y={y}>{value}</text>)}
      </g>
    </g>}
    {kind === "slide" && <g transform="translate(44 10)">
      <rect width="152" height="100" rx="6" fill="#202e62" stroke="#839cda" strokeWidth="2" />
      <path d="M0 20h152M0 40h152M0 60h152M0 80h152" stroke="#42548b" />
      <Block x={21} y={21} width={55} height={18} color="#ff9d4f" /><Block x={2} y={41} width={55} height={18} color="#af80ed" />
      <Block x={79} y={41} width={55} height={18} color="#6edb6c" /><Block x={21} y={61} width={74} height={18} color="#f96161" />
      <Block x={2} y={81} width={36} height={18} color="#a776ee" /><Block x={59} y={81} width={91} height={18} color="#54bff1" />
    </g>}
    {kind === "chess" && <g transform="translate(67 10)">
      {Array.from({ length: 36 }, (_, i) => <rect key={i} x={i % 6 * 18} y={Math.floor(i / 6) * 17} width="18" height="17" fill={(i + Math.floor(i / 6)) % 2 ? "#985d39" : "#f6d3a0"} />)}
      <g fontFamily="Segoe UI Symbol, DejaVu Sans, serif" fontSize="45" textAnchor="middle">
        <text x="69" y="48" fill="#2e2420" stroke="#171414" strokeWidth=".6">♛</text>
        <text x="41" y="83" fill="#fff4d2" stroke="#584030" strokeWidth="1">♞</text>
      </g>
    </g>}
    {kind === "scrabble" && <g transform="translate(65 11)">
      {Array.from({ length: 35 }, (_, i) => <rect key={i} x={i % 7 * 16} y={Math.floor(i / 7) * 19} width="15" height="18" rx="2"
        fill={i % 9 === 0 ? "#ed527c" : i % 6 === 0 ? "#81c7f0" : "#e8e8ed"} />)}
      {([["P", 1, 2, 3], ["L", 2, 2, 1], ["A", 3, 2, 1], ["Y", 4, 2, 4], ["A", 4, 3, 1], ["R", 4, 4, 1]] as const).map(([letter, x, y, points]) => <g key={x * 10 + y}>
        <Block x={x * 16} y={y * 19} width={15} height={18} color="#ffdb86" />
        <text x={x * 16 + 7.4} y={y * 19 + 12} textAnchor="middle" fill="#423921" fontWeight="800" fontSize="11">{letter}</text>
        <text x={x * 16 + 11.2} y={y * 19 + 16} fill="#423921" fontSize="4">{points}</text>
      </g>)}
    </g>}
    {kind === "royal" && <g transform="translate(60 12)">
      <rect x="-5" y="-5" width="131" height="105" rx="9" fill="#22205b" stroke="#f5c469" strokeWidth="2" />
      {Array.from({ length: 24 }, (_, i) => <Block key={i} x={i % 6 * 20} y={Math.floor(i / 6) * 24} width={18} height={21}
        color={["#f86b72", "#52bafb", "#65d372", "#ffd465", "#c880eb"][(i * 7 + Math.floor(i / 6)) % 5]!} />)}
    </g>}
  </svg>;
}
