"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { RoundProps } from "./BlockGames";
import { ONE_LINE_LEVELS, ONE_LINE_SIDE as SIDE, oneLineAdjacent, oneLineHint, oneLineLevel } from "./oneLineLevels";
import styles from "./PrimeLab.module.css";

export function OneLine({ onScore, onEnd, learn, arcade, progressKey, paused }: RoundProps) {
  const [level, setLevel] = useState(0);
  const [finishedCampaign, setFinishedCampaign] = useState(false);
  const cells = oneLineLevel(level);
  const [path, setPath] = useState<number[]>(() => [cells[0]!]);
  const pathRef = useRef(path);
  const pointer = useRef<{ id: number; x: number; y: number; lastHit: number } | null>(null);
  const complete = path.length === cells.length;
  const storageKey = progressKey ? `prime-rules:one-line:v2:${progressKey}` : null;

  const reset = useCallback((index: number) => {
    setLevel(index);
    pathRef.current = [oneLineLevel(index)[0]!];
    setPath(pathRef.current);
    pointer.current = null;
  }, []);

  useEffect(() => {
    if (!storageKey) return;
    try {
      const saved = Number(localStorage.getItem(storageKey));
      if (saved === ONE_LINE_LEVELS) setFinishedCampaign(true);
      else if (Number.isInteger(saved) && saved > 0 && saved < ONE_LINE_LEVELS) reset(saved);
    } catch {
      // Keep playing when browser storage is unavailable.
    }
  }, [storageKey, reset]);

  useEffect(() => {
    if (!complete || paused || level >= ONE_LINE_LEVELS - 1) return;
    const timer = window.setTimeout(() => reset(level + 1), 950);
    return () => window.clearTimeout(timer);
  }, [complete, level, paused, reset]);

  function commit(next: number[]) {
    pathRef.current = next;
    setPath(next);
    if (next.length !== cells.length) return;
    const score = arcade ? (level + 1) * 5 : Math.min(100, (level + 1) * 5);
    if (storageKey) {
      try {
        const highest = Number(localStorage.getItem(storageKey)) || 0;
        localStorage.setItem(storageKey, String(Math.max(highest, level + 1)));
      } catch {
        // Storage can be blocked in private browser contexts.
      }
    }
    if (level === ONE_LINE_LEVELS - 1) onEnd(score);
    else onScore(score);
  }

  function visit(cell: number) {
    const trail = pathRef.current;
    const tail = trail.at(-1)!;
    if (paused || !cells.includes(cell) || trail.length === cells.length || cell === tail) return;
    if (cell === trail.at(-2)) commit(trail.slice(0, -1));
    else if (oneLineAdjacent(tail, cell) && !trail.includes(cell)) commit([...trail, cell]);
  }

  const rows = cells.map((cell) => Math.floor(cell / SIDE)), columns = cells.map((cell) => cell % SIDE);
  const top = Math.min(...rows), left = Math.min(...columns);
  const height = Math.max(...rows) - top + 1, width = Math.max(...columns) - left + 1;
  const xy = (cell: number) => [cell % SIDE - left + 0.5, Math.floor(cell / SIDE) - top + 0.5] as const;
  const [startX, startY] = xy(cells[0]!);
  const [endX, endY] = xy(path.at(-1)!);
  const palette = ["#ffb258", "#6edcc4", "#aaa0ff", "#fa86ad", "#7bbcfb"];
  const color = palette[Math.floor(level / 4) % palette.length];

  if (finishedCampaign) return <div className={styles.frame} data-game="line">
    <strong>All {ONE_LINE_LEVELS} levels solved</strong>
    <div className={styles.controls}><button type="button" onClick={() => {
      if (storageKey) {
        try { localStorage.removeItem(storageKey); } catch { /* Browser storage is optional. */ }
      }
      setFinishedCampaign(false);
      reset(0);
    }}>Replay from level 1</button></div>
  </div>;

  return <div className={styles.frame} data-game="line">
    <div className={styles.lineHud}>
      <button type="button" aria-label="Reset path" onClick={() => reset(level)}>↻</button>
      <strong>Level {level + 1}</strong>
      {learn ? <button type="button" disabled={complete} onClick={() => learn(() => commit(oneLineHint(cells, pathRef.current)))}>Clue</button> : <span />}
    </div>
    <div className={styles.lineBoard} style={{ gridTemplateColumns: `repeat(${width}, minmax(0, 1fr))`, maxWidth: width * 65, color }}
      onPointerDown={(event) => {
        if (pointer.current || complete || !event.isPrimary) return;
        const cell = Number((event.target as HTMLElement).closest<HTMLElement>("[data-cell]")?.dataset.cell);
        if (cell !== pathRef.current.at(-1)) return;
        pointer.current = { id: event.pointerId, x: event.clientX, y: event.clientY, lastHit: cell };
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        const last = pointer.current;
        if (!last || last.id !== event.pointerId) return;
        const dx = event.clientX - last.x, dy = event.clientY - last.y;
        const stride = event.currentTarget.clientWidth / width / 3;
        const steps = Math.max(1, Math.ceil(Math.hypot(dx, dy) / Math.max(4, stride)));
        for (let step = 1; step <= steps; step++) {
          const target = document.elementFromPoint(last.x + dx * step / steps, last.y + dy * step / steps);
          const button = target?.closest<HTMLElement>("[data-cell]");
          if (!button || !event.currentTarget.contains(button)) continue;
          const cell = Number(button.dataset.cell);
          if (last.lastHit === cell) continue;
          visit(cell);
          last.lastHit = cell;
        }
        last.x = event.clientX;
        last.y = event.clientY;
      }}
      onLostPointerCapture={(event) => { if (pointer.current?.id === event.pointerId) pointer.current = null; }}>
      {Array.from({ length: height * width }, (_, index) => {
        const cell = (top + Math.floor(index / width)) * SIDE + left + index % width;
        return cells.includes(cell) ? <button key={cell} type="button" data-cell={cell} data-filled={path.includes(cell) || undefined}
          data-start={cell === cells[0] || undefined}
          aria-label={`Row ${Math.floor(index / width) + 1}, column ${index % width + 1}${cell === cells[0] ? ", start" : ""}`}
          onClick={() => visit(cell)} /> : <span key={cell} />;
      })}
      <svg className={styles.lineTrail} viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
        <polyline points={path.map((cell) => xy(cell).join(",")).join(" ")} fill="none" stroke="currentColor" strokeWidth=".29" strokeLinejoin="round" strokeLinecap="round" />
        <circle cx={startX} cy={startY} r=".27" fill="#ffe4ad" />
        {path.length > 1 && <circle cx={endX} cy={endY} r=".17" fill="currentColor" />}
      </svg>
    </div>
    <div className={styles.lineFoot}>
      {complete && level < ONE_LINE_LEVELS - 1 ?
        <button type="button" onClick={() => reset(level + 1)}>Next level →</button> :
        <p className={styles.hint} role="status">{level === 0 ? "Drag one line from the starting point to fill all the squares." : `${path.length} / ${cells.length} squares`}</p>}
    </div>
  </div>;
}
