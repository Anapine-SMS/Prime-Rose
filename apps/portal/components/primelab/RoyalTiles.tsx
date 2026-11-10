"use client";

import { useRef, useState } from "react";
import type { RoundProps } from "./BlockGames";
import { randomIndex } from "./puzzles";
import styles from "./PrimeLab.module.css";

const SIZE = 7;
const GEMS = ["Red", "Blue", "Green", "Gold", "Purple"];
const row = (cell: number) => Math.floor(cell / SIZE);
const adjacent = (left: number, right: number) => Math.abs(row(left) - row(right)) + Math.abs(left % SIZE - right % SIZE) === 1;

export function matchCells(board: readonly number[]) {
  const matched = new Set<number>();
  for (let line = 0; line < SIZE; line++) for (const horizontal of [true, false]) {
    const cell = (i: number) => horizontal ? line * SIZE + i : i * SIZE + line;
    for (let start = 0; start < SIZE;) {
      let end = start + 1;
      while (end < SIZE && board[cell(start)] === board[cell(end)]) end++;
      if (end - start >= 3) for (let i = start; i < end; i++) matched.add(cell(i));
      start = end;
    }
  }
  return matched;
}

function swap(board: readonly number[], left: number, right: number) {
  const next = [...board];
  [next[left], next[right]] = [next[right]!, next[left]!];
  return next;
}

function hasMove(board: readonly number[]) {
  return board.some((_, cell) => [cell + 1, cell + SIZE].some((neighbor) =>
    neighbor < board.length && adjacent(cell, neighbor) && matchCells(swap(board, cell, neighbor)).size > 0));
}

function newBoard() {
  const board = Array.from({ length: SIZE * SIZE }, (_, cell) => cell);
  do {
    for (let cell = 0; cell < board.length; cell++) {
      const forbidden: number[] = [];
      if (cell % SIZE >= 2 && board[cell - 1] === board[cell - 2]) forbidden.push(board[cell - 1]!);
      if (cell >= 2 * SIZE && board[cell - SIZE] === board[cell - 2 * SIZE]) forbidden.push(board[cell - SIZE]!);
      const allowed = GEMS.map((_, index) => index).filter((index) => !forbidden.includes(index));
      board[cell] = allowed[randomIndex(allowed.length)]!;
    }
  } while (!hasMove(board));
  return board;
}

function refill(board: readonly number[], cleared: ReadonlySet<number>) {
  const next = [...board];
  for (let col = 0; col < SIZE; col++) {
    const column = Array.from({ length: SIZE }, (_, index) => index * SIZE + col);
    const kept = column.filter((cell) => !cleared.has(cell)).map((cell) => board[cell]!);
    const gems = [...Array.from({ length: SIZE - kept.length }, () => randomIndex(GEMS.length)), ...kept];
    column.forEach((cell, index) => { next[cell] = gems[index]!; });
  }
  return next;
}

export default function RoyalTiles({ onScore, onEnd, learn, arcade }: RoundProps) {
  const [board, setBoard] = useState(newBoard);
  const [selected, setSelected] = useState<number | null>(null);
  const [moves, setMoves] = useState(22);
  const [goal, setGoal] = useState(18);
  const [level, setLevel] = useState(1);
  const [score, setScore] = useState(0);
  const [message, setMessage] = useState("");
  const down = useRef<{ cell: number; x: number; y: number } | null>(null);
  const drag = useRef(false);

  function play(left: number, right: number) {
    if (!moves || !goal || !adjacent(left, right)) return;
    setSelected(null);
    let next = swap(board, left, right);
    let matched = matchCells(next);
    if (!matched.size) { setMessage("Make a row or column of three."); return; }
    let points = score, remaining = goal, cascade = 0;
    while (matched.size && cascade < 30) {
      if (matched.size >= 4 && cascade === 0) {
        const origin = matched.has(right) ? right : left;
        if (row(left) === row(right)) for (let i = 0; i < SIZE; i++) matched.add(row(origin) * SIZE + i);
        else for (let i = 0; i < SIZE; i++) matched.add(i * SIZE + origin % SIZE);
      }
      remaining = Math.max(0, remaining - [...matched].filter((cell) => next[cell] === (level - 1) % GEMS.length).length);
      points += matched.size * 10 * ++cascade;
      next = refill(next, matched);
      matched = matchCells(next);
    }
    setBoard(matched.size || !hasMove(next) ? newBoard() : next);
    setMoves(moves - 1);
    setGoal(remaining);
    setScore(points);
    setMessage(remaining ? cascade > 1 ? `${cascade} matches in a row!` : "" : "Level complete!");
    const result = arcade ? points : Math.min(100, Math.round(points / 20));
    onScore(result);
    if (moves === 1 && remaining && !learn) onEnd(result);
  }

  return <div className={styles.frame} data-game="royal">
    <div className={styles.royalHud}><span>Level <b>{level}</b></span><span>{GEMS[(level - 1) % GEMS.length]} goal <b>{goal}</b></span><span>Moves <b>{moves}</b></span></div>
    <div className={styles.royalBoard}>
      {board.map((gem, cell) => <button type="button" key={cell} data-gem={gem} data-royal-cell={cell}
        aria-label={`${GEMS[gem]} tile, row ${row(cell) + 1}, column ${cell % SIZE + 1}`}
        aria-pressed={selected === cell} disabled={!moves || !goal}
        onClick={() => {
          if (drag.current) { drag.current = false; return; }
          if (selected !== null && adjacent(selected, cell)) play(selected, cell);
          else setSelected(selected === cell ? null : cell);
        }}
        onPointerDown={(event) => { drag.current = false; down.current = { cell, x: event.clientX, y: event.clientY }; event.currentTarget.setPointerCapture(event.pointerId); }}
        onPointerCancel={() => { down.current = null; }}
        onPointerUp={(event) => {
          const start = down.current;
          down.current = null;
          if (!start || Math.hypot(start.x - event.clientX, start.y - event.clientY) < 7) return;
          drag.current = true;
          const target = document.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-royal-cell]");
          if (target) play(start.cell, Number(target.dataset.royalCell));
        }}><span /></button>)}
    </div>
    <p className={styles.hint} role="status">{message || "Swap adjacent tiles and collect the goal colour."}</p>
    <div className={styles.controls}>
      {!goal && <button type="button" onClick={() => { setLevel(level + 1); setBoard(newBoard()); setMoves(22); setGoal(Math.min(30, 18 + level)); setMessage(""); }}>Next level</button>}
      {!moves && goal > 0 && learn && <button type="button" onClick={() => learn(() => setMoves(5), () => onEnd(score))}>Earn five more moves</button>}
    </div>
  </div>;
}
