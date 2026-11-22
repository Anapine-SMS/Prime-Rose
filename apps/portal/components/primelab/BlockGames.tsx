"use client";

import { useRef, useState } from "react";
import { createPortal } from "react-dom";
import { BLOCK_SHAPES, canPlace, placeBlock, randomIndex, slideOffset, slideTurn, SLIDE_HEIGHT, SLIDE_WIDTH, type Bar } from "./puzzles";
import styles from "./PrimeLab.module.css";

export type RoundProps = {
  onScore: (score: number) => void;
  onEnd: (score: number) => void;
  learn?: (reward: () => void, fail?: () => void) => void;
  paused?: boolean;
  arcade?: boolean;
  progressKey?: string;
  bestScore?: number;
};

const COLORS = ["#38bdf8", "#a78bfa", "#fb923c", "#4ade80", "#f472b6", "#facc15", "#818cf8"];
const colorFor = (index: number) => COLORS[index % COLORS.length];

function makeTray() {
  return Array.from({ length: 3 }, () => ({ shape: BLOCK_SHAPES[randomIndex(BLOCK_SHAPES.length)]!, color: randomIndex(COLORS.length) + 1 }));
}

type Piece = ReturnType<typeof makeTray>[number];
type DragPosition = { left: number; top: number; size: number; cell: number | null };

function shapeSize(piece: Piece) {
  return { rows: 1 + Math.max(...piece.shape.map(([row]) => row)), columns: 1 + Math.max(...piece.shape.map(([, column]) => column)) };
}

export function BlockCombo({ onScore, onEnd, learn, arcade, paused, bestScore }: RoundProps) {
  const [board, setBoard] = useState<number[]>(() => Array(64).fill(0));
  const [tray, setTray] = useState(() => makeTray().map((piece) => piece as (typeof piece) | null));
  const [selected, setSelected] = useState<number | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const [celebration, setCelebration] = useState("");
  const [clearing, setClearing] = useState<number[]>([]);
  const [theme, setTheme] = useState("pink");
  const [floating, setFloating] = useState<DragPosition | null>(null);
  const drag = useRef<{ x: number; y: number; index: number } | null>(null);
  const moved = useRef(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const piece = selected === null ? null : tray[selected];

  function position(x: number, y: number, item: Piece, touch: boolean): DragPosition | null {
    const bounds = boardRef.current?.getBoundingClientRect();
    if (!bounds) return null;
    const size = bounds.width / 8;
    const { rows, columns } = shapeSize(item);
    const left = x - columns * size / 2;
    const top = y - rows * size / 2 - (touch ? size * 0.95 : 0);
    const column = Math.round((left - bounds.left) / size);
    const row = Math.round((top - bounds.top) / size);
    return { left, top, size, cell: row >= 0 && column >= 0 && row < 8 && column < 8 ? row * 8 + column : null };
  }

  function drop(slot: number, cell: number) {
    if (blocked || paused) return;
    const chosen = tray[slot];
    const row = Math.floor(cell / 8), column = cell % 8;
    if (!chosen || !canPlace(board, chosen.shape, row, column)) return;
    const result = placeBlock(board, chosen.shape, row, column, chosen.color);
    let nextTray = tray.map((item, index) => index === slot ? null : item);
    if (nextTray.every((item) => item === null)) nextTray = makeTray();
    if (result.cleared) {
      const filled = [...board]; for (const [r, c] of chosen.shape) filled[(row + r) * 8 + column + c] = chosen.color;
      setCelebration(result.cleared > 1 ? "Brilliant escape!" : "Great clear!");
      window.setTimeout(() => setCelebration(""), 950);
      setClearing(filled.flatMap((value, i) => value && !result.board[i] ? [i] : []));
      window.setTimeout(() => setClearing([]), 480);
    }
    const points = score + chosen.shape.length + result.cleared * result.cleared * 10;
    setScore(points);
    setBoard(result.board);
    setTray(nextTray);
    setSelected(null);
    setHover(null);
    const scoreForRound = arcade ? points : Math.min(100, Math.round(points / 5));
    onScore(scoreForRound);
    if (!nextTray.some((item) => item && result.board.some((_, i) => canPlace(result.board, item.shape, Math.floor(i / 8), i % 8)))) {
      if (learn) setBlocked(true);
      else onEnd(scoreForRound);
    }
  }

  function earnTray() {
    learn?.(() => {
      const fit = BLOCK_SHAPES.filter((shape) => board.some((_, i) => canPlace(board, shape, Math.floor(i / 8), i % 8)));
      if (!fit.length) { onEnd(score); return; }
      setTray(Array.from({ length: 3 }, () => ({ shape: fit[randomIndex(fit.length)]!, color: randomIndex(COLORS.length) + 1 })));
      setBlocked(false);
    }, () => onEnd(score));
  }

  const preview = new Set<number>();
  if (piece && hover !== null && canPlace(board, piece.shape, Math.floor(hover / 8), hover % 8)) {
    for (const [row, column] of piece.shape) preview.add(hover + row * 8 + column);
  }

  return <div className={styles.frame} data-game="blocks" data-theme={theme}>
    <div className={styles.blockHud}><small>👑 {Math.max(bestScore ?? 0, score).toLocaleString()}</small><strong>{score.toLocaleString()}</strong></div>
    {celebration && <span className={styles.blockCelebration} role="status">{celebration}</span>}
    <div className={styles.controls}><button type="button" aria-label="Change block theme" onClick={() => setTheme(theme === "pink" ? "blue" : "pink")}>◐ Theme</button>{learn && !blocked && <button type="button" disabled={paused} onClick={earnTray}>Earn new blocks</button>}</div>
    <div className={styles.blockBoard} ref={boardRef} onPointerLeave={() => setHover(null)}>
      {board.map((value, index) => <button key={index} type="button" className={styles.blockCell}
        aria-label={`Row ${Math.floor(index / 8) + 1}, column ${index % 8 + 1}`}
        data-preview={preview.has(index) || undefined} data-clearing={clearing.includes(index) || undefined}
        style={value ? { backgroundColor: colorFor(value - 1) } : undefined}
        onPointerEnter={() => setHover(index)} onFocus={() => setHover(index)}
        onClick={() => selected !== null && drop(selected, index)} />)}
    </div>
    <div className={styles.tray}>
      {tray.map((item, index) => item ? <button key={index} type="button" disabled={blocked || paused} aria-label={`Piece ${index + 1}, ${item.shape.length} squares`} aria-pressed={selected === index}
        onPointerDown={(event) => {
          drag.current = { x: event.clientX, y: event.clientY, index };
          moved.current = false;
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (!drag.current || Math.hypot(event.clientX - drag.current.x, event.clientY - drag.current.y) < 5) return;
          moved.current = true;
          setSelected(index);
          const next = position(event.clientX, event.clientY, item, event.pointerType === "touch");
          setFloating(next);
          setHover(next?.cell ?? null);
        }}
        onPointerUp={(event) => {
          const cell = position(event.clientX, event.clientY, item, event.pointerType === "touch")?.cell;
          if (drag.current && moved.current && cell != null) drop(drag.current.index, cell);
          drag.current = null;
          setFloating(null);
          setHover(null);
        }}
        onLostPointerCapture={() => { drag.current = null; setFloating(null); setHover(null); }}
        onClick={() => {
          if (moved.current) { moved.current = false; return; }
          setSelected(selected === index ? null : index);
        }}>
        <span className={styles.shape} style={{ visibility: floating && selected === index ? "hidden" : undefined,
          gridTemplateRows: `repeat(${shapeSize(item).rows}, 1em)`, gridTemplateColumns: `repeat(${shapeSize(item).columns}, 1em)` }}>{item.shape.map(([row, column]) => <i key={row * 4 + column}
          style={{ gridRow: row + 1, gridColumn: column + 1, backgroundColor: colorFor(item.color - 1) }} />)}</span>
      </button> : <span key={index} />)}
    </div>
    {floating && piece && createPortal(<div className={styles.dragPiece} aria-hidden="true" style={{
      left: floating.left, top: floating.top,
      gridTemplateColumns: `repeat(${shapeSize(piece).columns}, ${floating.size - 1}px)`,
      gridTemplateRows: `repeat(${shapeSize(piece).rows}, ${floating.size - 1}px)`, gap: 1,
    }}>{piece.shape.map(([row, column]) => <i key={row * 4 + column}
      style={{ gridRow: row + 1, gridColumn: column + 1, backgroundColor: colorFor(piece.color - 1) }} />)}</div>, document.body)}
    {blocked ? <div className={styles.controls}>
      <span>No blocks fit.</span><button type="button" onClick={earnTray}>Earn a new tray</button>
    </div> : <p className={styles.hint}>Drag a piece to the board, or tap a piece and then a square. Fill a row or column to clear it.</p>}
  </div>;
}

const INITIAL_BARS: readonly Bar[] = [
  { id: 0, row: 7, column: 2, length: 2, color: 2 }, { id: 1, row: 8, column: 0, length: 2, color: 1 },
  { id: 2, row: 8, column: 4, length: 3, color: 3 }, { id: 3, row: 9, column: 0, length: 4, color: 0 },
  { id: 4, row: 9, column: 5, length: 3, color: 4 },
];

function upcomingRow(id: number): Bar[] {
  const bars: Bar[] = [];
  let column = randomIndex(2);
  while (column < SLIDE_WIDTH - 1) {
    const length = Math.min(SLIDE_WIDTH - column, randomIndex(3) + 1);
    bars.push({ id: id + bars.length, row: SLIDE_HEIGHT - 1, column, length, color: randomIndex(COLORS.length) });
    column += length + randomIndex(2) + 1;
  }
  return bars;
}

export function BlockSlide({ onScore, onEnd, learn, arcade }: RoundProps) {
  const [bars, setBars] = useState(INITIAL_BARS);
  const [next, setNext] = useState(() => upcomingRow(10));
  const [selected, setSelected] = useState<number | null>(null);
  const [score, setScore] = useState(0);
  const [blocked, setBlocked] = useState(false);
  const [message, setMessage] = useState("");
  const [slide, setSlide] = useState<{ id: number; pixels: number } | null>(null);
  const drag = useRef<{ x: number; id: number } | null>(null);
  const board = useRef<HTMLDivElement>(null);
  const nextId = useRef(20);

  function move(id: number, offset: number) {
    if (blocked) return;
    const result = slideTurn(bars, id, offset, next);
    if (!result) { setMessage("That block has no room in that direction."); return; }
    const points = score + result.cleared * result.cleared * 100;
    setBars(result.bars);
    setScore(points);
    setMessage(result.cleared ? `${result.cleared} row${result.cleared === 1 ? "" : "s"} cleared` : "");
    setNext(upcomingRow(nextId.current));
    nextId.current += 10;
    const scoreForRound = arcade ? points : Math.min(100, points / 10);
    onScore(scoreForRound);
    if (result.over) {
      if (learn) setBlocked(true);
      else onEnd(scoreForRound);
    }
  }

  return <div className={styles.frame} data-game="slide">
    <div className={styles.stat}><span>Score</span><strong>{score}</strong></div>
    <div className={styles.slideBoard} ref={board}>
      {bars.map((bar) => <button key={bar.id} type="button" className={styles.slideBar} aria-pressed={selected === bar.id}
        aria-label={`Block, row ${bar.row + 1}, column ${bar.column + 1}, length ${bar.length}`}
        style={{ gridRow: bar.row + 1, gridColumn: `${bar.column + 1} / span ${bar.length}`, backgroundColor: colorFor(bar.color),
          transform: slide?.id === bar.id ? `translateX(${slide.pixels}px)` : undefined, zIndex: slide?.id === bar.id ? 1 : undefined }}
        onPointerDown={(event) => {
          if (blocked) return;
          drag.current = { x: event.clientX, id: bar.id };
          event.currentTarget.setPointerCapture(event.pointerId);
        }}
        onPointerMove={(event) => {
          if (drag.current?.id !== bar.id || !board.current) return;
          const size = board.current.clientWidth / SLIDE_WIDTH;
          const pixels = event.clientX - drag.current.x;
          const minimum = slideOffset(bars, bar, -SLIDE_WIDTH) * size;
          const maximum = slideOffset(bars, bar, SLIDE_WIDTH) * size;
          setSlide({ id: bar.id, pixels: Math.max(minimum, Math.min(maximum, pixels)) });
        }}
        onPointerUp={(event) => {
          if (!drag.current || !board.current) return;
          const offset = Math.round((event.clientX - drag.current.x) / (board.current.clientWidth / SLIDE_WIDTH));
          if (offset) move(bar.id, offset);
          drag.current = null;
          setSlide(null);
        }}
        onLostPointerCapture={() => { drag.current = null; setSlide(null); }}
        onClick={() => setSelected(bar.id)}
        onKeyDown={(event) => {
          if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
          event.preventDefault();
          move(bar.id, event.key === "ArrowLeft" ? -1 : 1);
        }} />)}
    </div>
    <div className={styles.slideNext} aria-label="Next row">
      {next.map((bar) => <span key={bar.id} style={{ gridColumn: `${bar.column + 1} / span ${bar.length}`, backgroundColor: colorFor(bar.color) }} />)}
    </div>
    <div className={styles.controls}>
      <button type="button" disabled={selected === null} onClick={() => selected !== null && move(selected, -1)}>← Slide</button>
      <button type="button" disabled={selected === null} onClick={() => selected !== null && move(selected, 1)}>Slide →</button>
    </div>
    {blocked && <div className={styles.controls}><button type="button" onClick={() => learn?.(() => {
      setBars((current) => current.filter((bar) => bar.row > 1));
      setBlocked(false);
      setMessage("Top two rows cleared.");
    }, () => onEnd(score))}>Earn room to continue</button></div>}
    <p className={styles.hint} role="status">{blocked ? "The blocks reached the top." : message || "Slide blocks sideways to fill a row. A new row rises after each move."}</p>
  </div>;
}
